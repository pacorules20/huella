import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent as RMouseEvent,
  type ReactNode
} from 'react'
import { Eraser } from 'lucide-react'
import { A4, type Page } from '@shared/types'
import { InkEngine, toWorld, type Camera, type PageSlot } from '../ink/InkEngine'
import { currentToolState, SIZES, useTools } from '../../store/tools'
import type { SpreadView } from '../../store/vault'
import { cameraMemory, useZoomLabel, ZOOM_MAX, ZOOM_MIN, type SavedCamera } from '../../store/camera'
import { PageFlip, type FlipState } from './PageFlip'
import { ViewControls, zoomIn, zoomOut } from './ViewControls'
import { notify, openMenu, useDialog } from '../../store/ui'
import { round2 } from '../ink/input'
import { placeImageFile, usePlacing } from '../stickers/placing'
import { useCommandHandlers } from '../../store/commands'
import { StickerPlacer, type PlacedSticker } from '../stickers/StickerPlacer'

export interface SpreadSide {
  page: Page | null
  /** Lo que se ve cuando no hay hoja de ese lado (interior de la tapa). */
  placeholder?: ReactNode
  footer?: ReactNode
}

interface Props {
  tabId: string
  left: SpreadSide
  right: SpreadSide
  onPageChange: (page: Page) => void
  onEngine: (engine: InkEngine | null) => void
  coverColor: string
  /** Paso de hoja en curso, si lo hay. */
  flip: FlipState | null
  onFlipDone: () => void
  view: SpreadView
  onView: (v: SpreadView) => void
  /** Botones extra para los controles flotantes (miniaturas, exportar). */
  extraControls?: ReactNode
}

const SPREAD_W = A4.w * 2
/** Márgenes alrededor de la hoja con zoom 1: arriba, costados y abajo (pies de página + barra de herramientas). */
const PAD_TOP = 64
const PAD_SIDE = 56
const PAD_BOTTOM = 64 + 40 + 30

/** Parte del spread que muestra cada vista, en mm. */
const RANGE: Record<SpreadView, [number, number]> = {
  both: [0, SPREAD_W],
  left: [0, A4.w],
  right: [A4.w, SPREAD_W]
}

/** La cámara con la que arranca una pestaña sin cámara guardada. */
export function defaultCamera(view: SpreadView): SavedCamera {
  return { zoom: 1, cx: (RANGE[view][0] + RANGE[view][1]) / 2, cy: A4.h / 2, rot: 0 }
}

/**
 * mm del spread → px de una vista de `w` × `h`, para una cámara guardada. Es la misma
 * cuenta que usa el spread, así la tapa puede animarse hasta donde van a quedar las hojas.
 */
export function spreadCamera(c: SavedCamera, view: SpreadView, w: number, h: number): Camera {
  const [x0, x1] = RANGE[view]
  const usableW = Math.max(50, w - PAD_SIDE * 2)
  const usableH = Math.max(50, h - PAD_TOP - PAD_BOTTOM)
  const s = Math.min(usableW / (x1 - x0), usableH / A4.h) * c.zoom
  const center = { x: PAD_SIDE + usableW / 2, y: PAD_TOP + usableH / 2 }
  const cos = Math.cos(c.rot)
  const sin = Math.sin(c.rot)
  return {
    s,
    r: c.rot,
    tx: center.x - s * (c.cx * cos - c.cy * sin),
    ty: center.y - s * (c.cx * sin + c.cy * cos)
  }
}

/**
 * El spread como un lienzo con cámara (como Figma o Excalidraw): los canvas son del
 * tamaño de la ventana y mover o hacer zoom solo cambia la cámara.
 *  - Ctrl+rueda o pellizco del trackpad: zoom hacia el cursor.
 *  - Rueda: desplazar (con Shift, en horizontal).
 *  - Barra espaciadora + arrastrar, o botón del medio: mover la vista.
 *  - Alt+rueda, o R + arrastrar: girar la vista (como inclinar el papel sobre la mesa).
 * La cámara de cada pestaña se recuerda: el zoom se mantiene al pasar de hoja.
 */
export function Spread({
  tabId,
  left,
  right,
  onPageChange,
  onEngine,
  coverColor,
  flip,
  onFlipDone,
  view,
  onView,
  extraControls
}: Props) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const baseRef = useRef<HTMLCanvasElement>(null)
  const inkRef = useRef<HTMLCanvasElement>(null)
  const liveGroupRef = useRef<HTMLDivElement>(null)
  const liveStableRef = useRef<HTMLCanvasElement>(null)
  const liveTailRef = useRef<HTMLCanvasElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const cursorRef = useRef<HTMLDivElement>(null)
  const [panning, setPanning] = useState(false)
  const [rotating, setRotating] = useState(false)
  const tool = useTools((s) => s.tool)
  const eraserIndex = useTools((s) => s.sizeIndex.eraser)
  const engineRef = useRef<InkEngine | null>(null)
  const onPageChangeRef = useRef(onPageChange)
  onPageChangeRef.current = onPageChange

  // ── Cámara ─────────────────────────────────────────
  // zoom relativo al ajuste, el punto del spread (mm) que queda en el centro del área útil
  // y el giro de la vista alrededor de ese punto.
  const cam = useRef(cameraMemory.get(tabId) ?? defaultCamera(view))
  const size = useRef({ w: 0, h: 0 })
  /** Quienes siguen la cámara fuera del motor (el sticker que se está ubicando). */
  const camSubs = useRef(new Set<() => void>())
  const subscribeCamera = useCallback((cb: () => void) => {
    camSubs.current.add(cb)
    return () => void camSubs.current.delete(cb)
  }, [])
  const placing = usePlacing((s) => s.placing)
  const viewRef = useRef(view)
  const eraserRef = useRef(0)
  eraserRef.current = SIZES.eraser[eraserIndex]

  /** Centro del área útil (px de la vista): ahí queda el punto (cx, cy) y alrededor de él se gira. */
  const usableCenter = useCallback(() => {
    const { w, h } = size.current
    return {
      x: PAD_SIDE + Math.max(50, w - PAD_SIDE * 2) / 2,
      y: PAD_TOP + Math.max(50, h - PAD_TOP - PAD_BOTTOM) / 2
    }
  }, [])

  /** Escala (px por mm) con la que la vista sin girar entra justo en el área útil. */
  const fitScale = useCallback(() => {
    const { w, h } = size.current
    const [x0, x1] = RANGE[viewRef.current]
    const usableW = Math.max(50, w - PAD_SIDE * 2)
    const usableH = Math.max(50, h - PAD_TOP - PAD_BOTTOM)
    return Math.min(usableW / (x1 - x0), usableH / A4.h)
  }, [])

  const screenCamera = useCallback(
    (): Camera => spreadCamera(cam.current, viewRef.current, size.current.w, size.current.h),
    []
  )

  /** Aplica la cámara: motor, capa de controles (tapa, pies de página, paso de hoja) y memoria de la pestaña. */
  const apply = useCallback(
    (sharp = false) => {
      const c = cam.current
      const [x0, x1] = RANGE[viewRef.current]
      c.cx = Math.min(x1, Math.max(x0, c.cx))
      c.cy = Math.min(A4.h, Math.max(0, c.cy))
      const sc = screenCamera()
      engineRef.current?.setCamera(sc, sharp)
      const box = boxRef.current!
      box.style.transform = `translate(${sc.tx}px, ${sc.ty}px) rotate(${sc.r}rad)`
      box.style.width = `${SPREAD_W * sc.s}px`
      box.style.height = `${A4.h * sc.s}px`
      // Con la hoja muy chica, los pies de página no entran: se esconden.
      box.classList.toggle('compact', A4.w * sc.s < 150)
      cursorRef.current!.style.width = cursorRef.current!.style.height = `${eraserRef.current * sc.s}px`
      cameraMemory.set(tabId, { ...c })
      for (const cb of camSubs.current) cb()
      const z = Math.round(c.zoom * 100) / 100
      const deg = Math.round((c.rot * 180) / Math.PI)
      const label = useZoomLabel.getState()
      if (label.zoom !== z || label.deg !== deg) useZoomLabel.setState({ zoom: z, deg })
    },
    [screenCamera, tabId]
  )

  /** Zoom hacia un punto de la vista (px CSS); sin punto, hacia el centro del área útil. */
  const zoomTo = useCallback(
    (zoom: number, at?: { x: number; y: number }) => {
      const p = at ?? usableCenter()
      // Punto del spread (mm) bajo el cursor: tiene que seguir ahí después del zoom.
      const before = toWorld(screenCamera(), p.x, p.y)
      cam.current.zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom))
      const after = toWorld(screenCamera(), p.x, p.y)
      cam.current.cx += before.x - after.x
      cam.current.cy += before.y - after.y
      apply()
    },
    [apply, screenCamera, usableCenter]
  )

  /**
   * Gira la vista a un ángulo (radianes) alrededor de un punto de la vista (px CSS); sin punto,
   * alrededor del centro del área útil. Cerca de los ángulos rectos se engancha.
   */
  const rotateTo = useCallback(
    (rot: number, at?: { x: number; y: number }, sharp = false) => {
      const TAU = Math.PI * 2
      let r = ((rot % TAU) + TAU) % TAU
      if (r > Math.PI) r -= TAU
      const snap = Math.round(r / (Math.PI / 2)) * (Math.PI / 2)
      if (Math.abs(r - snap) < SNAP) r = snap
      if (Math.abs(r) < 1e-9) r = 0
      const p = at ?? usableCenter()
      const before = toWorld(screenCamera(), p.x, p.y)
      cam.current.rot = r
      const after = toWorld(screenCamera(), p.x, p.y)
      cam.current.cx += before.x - after.x
      cam.current.cy += before.y - after.y
      apply(sharp)
    },
    [apply, screenCamera, usableCenter]
  )

  const panBy = useCallback(
    (dx: number, dy: number) => {
      // El arrastre es en la pantalla: con la vista girada, se gira al revés para pasarlo a mm.
      const { s, r } = screenCamera()
      const cos = Math.cos(r)
      const sin = Math.sin(r)
      cam.current.cx -= (dx * cos + dy * sin) / s
      cam.current.cy -= (-dx * sin + dy * cos) / s
      apply()
    },
    [apply, screenCamera]
  )

  /** Ajustar a la ventana: centra y elige el zoom para que entre entera, aunque esté girada. */
  const fitView = useCallback(() => {
    const [x0, x1] = RANGE[viewRef.current]
    const { rot } = cam.current
    const w = x1 - x0
    const cos = Math.abs(Math.cos(rot))
    const sin = Math.abs(Math.sin(rot))
    // Caja que ocupa la vista girada, relativa a la sin girar (que con zoom 1 entra justo).
    const { w: vw, h: vh } = size.current
    const usableW = Math.max(50, vw - PAD_SIDE * 2)
    const usableH = Math.max(50, vh - PAD_TOP - PAD_BOTTOM)
    const fit = fitScale()
    const zoom = Math.min(usableW / ((w * cos + A4.h * sin) * fit), usableH / ((w * sin + A4.h * cos) * fit))
    cam.current = {
      zoom: Math.min(1, zoom),
      cx: (x0 + x1) / 2,
      cy: A4.h / 2,
      rot
    }
    apply(true)
  }, [apply, fitScale])

  /** Enderezar: la vista vuelve a 0° y se ajusta a la ventana. */
  const straighten = useCallback(() => {
    cam.current.rot = 0
    fitView()
  }, [fitView])

  // ── Motor ──────────────────────────────────────────

  const leftPage = left.page
  const rightPage = right.page

  // Antes de pintar: el spread nuevo ya aparece dibujado (debajo de la animación).
  useLayoutEffect(() => {
    const slots: PageSlot[] = []
    if (leftPage) slots.push({ page: leftPage, x: 0 })
    if (rightPage) slots.push({ page: rightPage, x: A4.w })

    const layers = {
      base: baseRef.current!,
      ink: inkRef.current!,
      liveGroup: liveGroupRef.current!,
      stable: liveStableRef.current!,
      tail: liveTailRef.current!
    }
    const engine = new InkEngine(viewportRef.current!, layers, slots, currentToolState, (page) => {
      useTools.getState().setCanUndo(engine.canUndo)
      onPageChangeRef.current(page)
    })
    const detach = engine.attach()
    useTools.getState().setCanUndo(false)
    engineRef.current = engine
    engine.enabled = !usePlacing.getState().placing
    onEngine(engine)
    engine.setRange(...RANGE[viewRef.current])
    engine.setCamera(screenCamera(), true)
    if (size.current.w) engine.setSize(size.current.w, size.current.h)

    return () => {
      detach()
      engineRef.current = null
      onEngine(null)
    }
  }, [leftPage, rightPage, onEngine, screenCamera])

  // Tamaño de la vista.
  useLayoutEffect(() => {
    const vp = viewportRef.current!
    const ro = new ResizeObserver(() => {
      size.current = { w: vp.clientWidth, h: vp.clientHeight }
      engineRef.current?.setCamera(screenCamera(), true)
      engineRef.current?.setSize(size.current.w, size.current.h)
      apply(true)
    })
    ro.observe(vp)
    return () => ro.disconnect()
  }, [apply, screenCamera])

  // Cambió la vista: entre hoja izquierda y derecha se conserva el zoom (como al leer);
  // al pasar de una a dos hojas (o al revés) se vuelve a ajustar a la ventana.
  useLayoutEffect(() => {
    const prev = viewRef.current
    if (prev === view) return
    viewRef.current = view
    engineRef.current?.setRange(...RANGE[view])
    if (prev !== 'both' && view !== 'both') {
      cam.current.cx += view === 'right' ? A4.w : -A4.w
      apply(true)
    } else fitView()
  }, [view, apply, fitView])

  // ── Gestos ─────────────────────────────────────────

  useEffect(() => {
    const vp = viewportRef.current!
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      if (engineRef.current?.drawing) return
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? vp.clientHeight : 1
      const r = vp.getBoundingClientRect()
      if (e.altKey) {
        // Una muesca de rueda (~100) gira 15°; el trackpad, de forma continua.
        const d = (e.deltaY || e.deltaX) * unit
        rotateTo(cam.current.rot + (d * ROTATE_STEP) / 100, {
          x: e.clientX - r.left,
          y: e.clientY - r.top
        })
      } else if (e.ctrlKey || e.metaKey) {
        zoomTo(cam.current.zoom * Math.exp(-e.deltaY * unit * 0.0018), {
          x: e.clientX - r.left,
          y: e.clientY - r.top
        })
      } else if (e.shiftKey && !e.deltaX) {
        panBy(-e.deltaY * unit, 0)
      } else {
        panBy(-e.deltaX * unit, -e.deltaY * unit)
      }
    }
    vp.addEventListener('wheel', onWheel, { passive: false })
    return () => vp.removeEventListener('wheel', onWheel)
  }, [zoomTo, panBy, rotateTo])

  // Zoom desde la paleta y los atajos (ver store/commands.ts).
  useCommandHandlers(() => [
    {
      id: 'zoom.in',
      run: () => zoomTo(zoomIn(cam.current.zoom)),
      enabled: () => cam.current.zoom < ZOOM_MAX
    },
    {
      id: 'zoom.out',
      run: () => zoomTo(zoomOut(cam.current.zoom)),
      enabled: () => cam.current.zoom > ZOOM_MIN
    },
    { id: 'zoom.fit', run: () => fitView() },
    {
      id: 'view.rotate.ccw',
      run: () => rotateTo(stepAngle(cam.current.rot, -1), undefined, true)
    },
    {
      id: 'view.rotate.cw',
      run: () => rotateTo(stepAngle(cam.current.rot, 1), undefined, true)
    },
    {
      id: 'view.rotate.reset',
      run: () => straighten(),
      enabled: () => cam.current.rot !== 0
    }
  ])

  // Mover la vista: barra espaciadora + arrastrar, o botón del medio.
  // Girarla: R + arrastrar, alrededor del centro del área útil.
  useEffect(() => {
    const vp = viewportRef.current!
    let spaceHeld = false
    let rHeld = false
    let drag: { x: number; y: number; id: number } | null = null
    let turn: { id: number; angle0: number; rot0: number } | null = null
    const angleAt = (e: PointerEvent) => {
      const r = vp.getBoundingClientRect()
      const c = usableCenter()
      return Math.atan2(e.clientY - r.top - c.y, e.clientX - r.left - c.x)
    }
    const setMode = (on: boolean) => {
      setPanning(on)
      if (engineRef.current) engineRef.current.enabled = !on && !usePlacing.getState().placing
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || isTyping(e)) return
      if (e.code === 'KeyR' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey) {
        rHeld = true
        setRotating(true)
        if (engineRef.current) engineRef.current.enabled = false
        return
      }
      if (e.code !== 'Space') return
      e.preventDefault()
      spaceHeld = true
      setMode(true)
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'KeyR') {
        rHeld = false
        if (!turn) endRotating()
        return
      }
      if (e.code !== 'Space') return
      spaceHeld = false
      if (!drag) setMode(false)
    }
    const endRotating = () => {
      setRotating(false)
      if (engineRef.current) engineRef.current.enabled = !spaceHeld && !usePlacing.getState().placing
    }
    // Si se suelta la R con la ventana sin foco, no queda trabado el modo girar.
    const onBlur = () => {
      rHeld = false
      if (!turn) endRotating()
    }
    const onDown = (e: PointerEvent) => {
      if (rHeld && e.button === 0 && !engineRef.current?.drawing) {
        e.preventDefault()
        e.stopImmediatePropagation()
        turn = { id: e.pointerId, angle0: angleAt(e), rot0: cam.current.rot }
        vp.setPointerCapture(e.pointerId)
        return
      }
      if (!spaceHeld && e.button !== 1) return
      if (engineRef.current?.drawing) return
      e.preventDefault()
      e.stopImmediatePropagation()
      setMode(true)
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId }
      vp.setPointerCapture(e.pointerId)
    }
    const onMove = (e: PointerEvent) => {
      if (turn && e.pointerId === turn.id) {
        rotateTo(turn.rot0 + angleAt(e) - turn.angle0)
        return
      }
      if (!drag || e.pointerId !== drag.id) return
      panBy(e.clientX - drag.x, e.clientY - drag.y)
      drag.x = e.clientX
      drag.y = e.clientY
    }
    const onUp = (e: PointerEvent) => {
      if (turn && e.pointerId === turn.id) {
        turn = null
        if (!rHeld) endRotating()
        apply(true)
        return
      }
      if (!drag || e.pointerId !== drag.id) return
      drag = null
      if (!spaceHeld) setMode(false)
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    // En captura, antes que el motor de tinta: así el arrastre no dibuja.
    vp.addEventListener('pointerdown', onDown, true)
    vp.addEventListener('pointermove', onMove)
    vp.addEventListener('pointerup', onUp)
    vp.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
      vp.removeEventListener('pointerdown', onDown, true)
      vp.removeEventListener('pointermove', onMove)
      vp.removeEventListener('pointerup', onUp)
      vp.removeEventListener('pointercancel', onUp)
    }
  }, [panBy, rotateTo, apply, usableCenter])

  // Círculo que muestra el tamaño real de la goma.
  useEffect(() => {
    const vp = viewportRef.current!
    const cursor = cursorRef.current!
    const move = (e: PointerEvent) => {
      const r = vp.getBoundingClientRect()
      cursor.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top}px)`
      cursor.style.opacity = '1'
    }
    const leave = () => (cursor.style.opacity = '0')
    vp.addEventListener('pointermove', move)
    vp.addEventListener('pointerleave', leave)
    return () => {
      vp.removeEventListener('pointermove', move)
      vp.removeEventListener('pointerleave', leave)
    }
  }, [])
  useEffect(() => apply(true), [eraserIndex, apply])

  // ── Stickers ───────────────────────────────────────

  useEffect(() => {
    usePlacing.setState({ available: true })
    return () => usePlacing.setState({ available: false, placing: null })
  }, [])

  // Mientras se ubica un sticker, el lápiz no dibuja.
  useEffect(() => {
    if (engineRef.current) engineRef.current.enabled = !placing
  }, [placing])

  /** Punto de la pantalla → mm del spread. */
  const toSpread = useCallback(
    (clientX: number, clientY: number) => {
      const r = viewportRef.current!.getBoundingClientRect()
      return toWorld(screenCamera(), clientX - r.left, clientY - r.top)
    },
    [screenCamera]
  )

  const confirmSticker = (file: string, s: PlacedSticker): boolean => {
    const [x0, x1] = RANGE[viewRef.current]
    const side = s.x < A4.w ? left : right
    const slotX = s.x < A4.w ? 0 : A4.w
    const page = side.page
    if (!page || s.x < x0 || s.x > x1 || s.y < 0 || s.y > A4.h) {
      notify('Poné el centro del sticker sobre una hoja')
      return false
    }
    page.stickers = [
      ...(page.stickers ?? []),
      {
        id: crypto.randomUUID(),
        file,
        x: round2(s.x - slotX),
        y: round2(s.y),
        w: round2(s.w),
        h: round2(s.h),
        rotation: Math.round(s.rotation * 1000) / 1000,
        createdAt: Date.now()
      }
    ]
    usePlacing.setState({ placing: null })
    engineRef.current?.pageEdited(page)
    return true
  }

  // Pegar una imagen del portapapeles (Ctrl+V).
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (useDialog.getState().dialog || usePlacing.getState().libraryOpen) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.kind === 'file' && i.type.startsWith('image/'))
      const file = item?.getAsFile()
      if (!file) return
      e.preventDefault()
      void placeImageFile(file)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  // Arrastrar una imagen desde el explorador de archivos.
  const onDragOver = (e: DragEvent) => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
    }
  }
  const onDrop = (e: DragEvent) => {
    const file = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'))
    if (!file) return
    e.preventDefault()
    void placeImageFile(file, toSpread(e.clientX, e.clientY))
  }

  // Clic derecho sobre un sticker: arrancarlo.
  const onContextMenu = (e: RMouseEvent) => {
    const hit = engineRef.current?.stickerAt(e.clientX, e.clientY)
    if (!hit) return
    openMenu(e, [
      {
        label: 'Arrancar sticker',
        icon: <Eraser size={14} />,
        danger: true,
        onClick: () => {
          hit.page.stickers = (hit.page.stickers ?? []).filter((x) => x.id !== hit.sticker.id)
          engineRef.current?.pageEdited(hit.page)
        }
      }
    ])
  }

  // La plantilla y el color de papel se cambian sobre la misma hoja: avisar al canvas que repinte el fondo.
  const paperKey = [leftPage, rightPage]
    .map((p) => (p ? `${p.paperColor}|${JSON.stringify(p.template)}` : ''))
    .join('/')
  useEffect(() => engineRef.current?.refreshPaper(), [paperKey])

  return (
    <div
      className={`viewport tool-${tool} view-${view} ${panning ? 'panning' : ''} ${rotating ? 'rotating' : ''} ${placing ? 'placing' : ''}`}
      ref={viewportRef}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onContextMenu={onContextMenu}
    >
      <canvas className="layer" ref={baseRef} />
      <canvas className="layer" ref={inkRef} />
      <div className="layer live-group" ref={liveGroupRef}>
        <canvas className="layer" ref={liveStableRef} />
        <canvas className="layer" ref={liveTailRef} />
      </div>
      {/* Lo que no es tinta, ubicado con la cámara: interior de tapa, pies de página y paso de hoja. */}
      <div className="spread-box" ref={boxRef}>
        <div className="half left">{!leftPage && left.placeholder}</div>
        <div className="half right">{!rightPage && right.placeholder}</div>
        {flip && (
          <PageFlip
            key={flip.id}
            flip={flip}
            coverColor={coverColor}
            to={{ left: leftPage, right: rightPage }}
            onDone={onFlipDone}
          />
        )}
        <div className="page-footers">
          <div className="left">{left.footer}</div>
          <div className="right">{right.footer}</div>
        </div>
      </div>
      {placing && (
        <StickerPlacer
          key={placing.file + (placing.at ? `${placing.at.x},${placing.at.y}` : '')}
          file={placing.file}
          at={placing.at ?? { x: cam.current.cx, y: cam.current.cy }}
          getCamera={screenCamera}
          subscribe={subscribeCamera}
          onConfirm={(s) => confirmSticker(placing.file, s)}
          onCancel={() => usePlacing.setState({ placing: null })}
        />
      )}
      <div className="eraser-cursor" ref={cursorRef} style={{ display: tool === 'eraser' ? 'block' : 'none' }} />
      <ViewControls
        view={view}
        onView={(v) => (v === view ? fitView() : onView(v))}
        onZoomIn={() => zoomTo(zoomIn(cam.current.zoom))}
        onZoomOut={() => zoomTo(zoomOut(cam.current.zoom))}
        onFit={fitView}
        onRotate={(dir) => rotateTo(stepAngle(cam.current.rot, dir), undefined, true)}
        onStraighten={straighten}
      >
        {extraControls}
      </ViewControls>
    </div>
  )
}

/** Giro de los botones, atajos y de cada muesca de Alt+rueda: 15°. */
const ROTATE_STEP = Math.PI / 12
/** Margen para engancharse a los ángulos rectos al girar a mano (~2°). */
const SNAP = 0.035

/** El siguiente múltiplo de 15° en esa dirección (desde un ángulo libre, el más cercano). */
function stepAngle(rot: number, dir: 1 | -1): number {
  const k = rot / ROTATE_STEP
  const near = Math.round(k)
  const next = Math.abs(k - near) < 0.01 ? near + dir : dir > 0 ? Math.ceil(k) : Math.floor(k)
  return next * ROTATE_STEP
}

function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
}
