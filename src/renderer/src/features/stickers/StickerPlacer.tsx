import { useEffect, useLayoutEffect, useReducer, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { Check, X } from 'lucide-react'
import { toScreen, toWorld, type Camera } from '../ink/InkEngine'
import { drawPhoto, imageKey, loadSticker, photoSize } from './images'

/** Sticker mientras se ubica, en mm del spread (centro, tamaño y giro). */
export interface PlacedSticker {
  x: number
  y: number
  w: number
  h: number
  rotation: number
}

interface Props {
  file: string
  /** Una foto se ubica igual que un sticker, pero se ve con su borde blanco. */
  kind?: 'photo'
  /** Dónde aparece (mm del spread). */
  at: { x: number; y: number }
  getCamera: () => Camera
  /** Avisa cuando la cámara se mueve (zoom, desplazar), para reubicar el recuadro. */
  subscribe: (cb: () => void) => () => void
  /** Pega el sticker. `false` si no se pudo (queda ubicándose). */
  onConfirm: (s: PlacedSticker) => boolean
  onCancel: () => void
}

/** Duración de la animación de pegado. */
const STICK_MS = 300

/** Lado mayor con el que aparece un sticker (y una foto), en mm. */
const INITIAL_SIZE = 60
const INITIAL_PHOTO_SIZE = 95
const MIN_SIZE = 8

/**
 * El sticker antes de pegarlo: se arrastra para moverlo, la esquina lo escala y el
 * punto de arriba lo gira. Enter o ✓ lo pega (y queda fijo); Esc o ✕ cancela.
 */
export function StickerPlacer({ file, kind, at, getCamera, subscribe, onConfirm, onCancel }: Props) {
  const [, rerender] = useReducer((x: number) => x + 1, 0)
  const st = useRef<PlacedSticker | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const [sticking, setSticking] = useState(false)
  const stickingRef = useRef(false)
  const onConfirmRef = useRef(onConfirm)
  onConfirmRef.current = onConfirm
  const onCancelRef = useRef(onCancel)
  onCancelRef.current = onCancel

  useEffect(() => subscribe(rerender), [subscribe])

  useLayoutEffect(() => {
    let cancelled = false
    const photo = kind === 'photo'
    loadSticker(imageKey({ file, kind }))
      .then((bmp) => {
        if (cancelled) return
        // Una foto ocupa su imagen más el borde blanco.
        const size = photo ? photoSize(bmp) : bmp
        const k = (photo ? INITIAL_PHOTO_SIZE : INITIAL_SIZE) / Math.max(size.width, size.height)
        st.current = {
          x: at.x,
          y: at.y,
          w: size.width * k,
          h: size.height * k,
          rotation: 0
        }
        rerender()
        requestAnimationFrame(() => {
          const c = canvasRef.current
          if (!c) return
          c.width = size.width
          c.height = size.height
          const ctx = c.getContext('2d')!
          if (!photo) return ctx.drawImage(bmp, 0, 0)
          ctx.translate(size.width / 2, size.height / 2)
          drawPhoto(ctx, bmp, size.width, size.height)
        })
      })
      .catch(() => onCancelRef.current())
    return () => {
      cancelled = true
    }
  }, [file, kind, at.x, at.y])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && st.current) {
        e.preventDefault()
        e.stopPropagation()
        stickRef.current()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onCancelRef.current()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  /**
   * Pegar: el sticker baja desde un poco más arriba (más grande y con sombra), se aprieta
   * contra la hoja y queda plano. Recién ahí pasa a la hoja, en el mismo lugar.
   */
  const stick = () => {
    const box = boxRef.current
    if (!st.current || stickingRef.current) return
    stickingRef.current = true
    setSticking(true)
    const done = () => {
      stickingRef.current = false
      if (!onConfirmRef.current(st.current!)) setSticking(false)
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!box || reduced) return done()
    const base = box.style.transform
    const anim = box.animate(
      [
        { transform: `${base} scale(1.07)`, filter: 'drop-shadow(0 14px 14px rgba(0,0,0,0.35))' },
        { transform: `${base} scale(0.97)`, filter: 'drop-shadow(0 1px 1px rgba(0,0,0,0.25))', offset: 0.7 },
        { transform: `${base} scale(1)`, filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))' }
      ],
      { duration: STICK_MS, easing: 'cubic-bezier(0.3, 0, 0.2, 1)' }
    )
    anim.onfinish = done
    anim.oncancel = () => (stickingRef.current = false)
  }
  const stickRef = useRef(stick)
  stickRef.current = stick

  const s = st.current
  if (!s) return null
  const cam = getCamera()
  const { x: cx, y: cy } = toScreen(cam, s.x, s.y)
  // En pantalla, el sticker se ve con su giro más el de la vista.
  const screenRot = s.rotation + cam.r

  type Pt = { x: number; y: number }
  /** Arrastre con captura del puntero: `fn` recibe el punto actual y el inicial (mm del spread). */
  const drag = (e: RPointerEvent, fn: (p: Pt, p0: Pt, start: PlacedSticker) => PlacedSticker) => {
    e.preventDefault()
    e.stopPropagation()
    const el = e.currentTarget as HTMLElement
    try {
      el.setPointerCapture(e.pointerId)
    } catch {
      // El puntero ya no está activo: se arrastra igual, sin captura.
    }
    const host = el.closest('.viewport, .cover-stage')!.getBoundingClientRect()
    const start = { ...s }
    const toMm = (ev: { clientX: number; clientY: number }): Pt => {
      return toWorld(getCamera(), ev.clientX - host.left, ev.clientY - host.top)
    }
    const p0 = toMm(e)
    const move = (ev: PointerEvent) => {
      st.current = fn(toMm(ev), p0, start)
      rerender()
    }
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
  }

  const onMoveDown = (e: RPointerEvent) =>
    !sticking &&
    drag(e, (p, p0, start) => ({
      ...start,
      x: start.x + p.x - p0.x,
      y: start.y + p.y - p0.y
    }))

  const onScaleDown = (e: RPointerEvent) =>
    drag(e, (p, _p0, start) => {
      const d0 = Math.hypot(start.w, start.h) / 2
      const k = Math.max(MIN_SIZE / Math.min(start.w, start.h), Math.hypot(p.x - start.x, p.y - start.y) / d0)
      return { ...start, w: start.w * k, h: start.h * k }
    })

  const onRotateDown = (e: RPointerEvent) =>
    drag(e, (p, _p0, start) => {
      let r = Math.atan2(p.y - start.y, p.x - start.x) + Math.PI / 2
      // Se engancha a los ángulos rectos si queda cerca.
      const snap = Math.round(r / (Math.PI / 2)) * (Math.PI / 2)
      if (Math.abs(r - snap) < 0.06) r = snap
      return { ...start, rotation: r }
    })

  // Alto del recuadro ya girado, para ubicar los botones arriba.
  const halfH = ((Math.abs(s.w * Math.sin(screenRot)) + Math.abs(s.h * Math.cos(screenRot))) / 2) * cam.s

  return (
    <div className={`sticker-placer-layer ${sticking ? 'sticking' : ''}`} onPointerDown={(e) => e.stopPropagation()}>
      <div
        ref={boxRef}
        className="sticker-placer"
        style={{
          left: cx,
          top: cy,
          width: s.w * cam.s,
          height: s.h * cam.s,
          transform: `translate(-50%, -50%) rotate(${screenRot}rad)`
        }}
        onPointerDown={onMoveDown}
      >
        <canvas ref={canvasRef} />
        <div className="sp-handle scale" title="Escalar" onPointerDown={onScaleDown} />
        <div className="sp-handle rotate" title="Girar" onPointerDown={onRotateDown} />
      </div>
      <div className="sticker-placer-actions" style={{ left: cx, top: Math.max(8, cy - halfH - 52) }}>
        <button className="btn primary" onClick={stick} title="Pegar (Enter)">
          <Check size={15} /> Pegar
        </button>
        <button className="btn" onClick={onCancel} title="Cancelar (Esc)">
          <X size={15} />
        </button>
      </div>
    </div>
  )
}
