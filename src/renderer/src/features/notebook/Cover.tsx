import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent as RMouseEvent
} from 'react'
import { BookImage, Eraser, ImagePlus, ImageOff, Sticker as StickerIcon } from 'lucide-react'
import { A4, STICKER_EXTS, type Notebook, type Page, type Sticker } from '@shared/types'
import { api, errorMessage } from '../../api'
import { notify, openMenu, useDialog } from '../../store/ui'
import { round2 } from '../ink/input'
import { InkEngine, toWorld, type Camera } from '../ink/InkEngine'
import { drawContent } from '../ink/render'
import { useInkCursor } from '../ink/cursor'
import { onStickerLoaded } from '../stickers/images'
import { currentToolState, useTools } from '../../store/tools'
import { imageKey, photoBorder, photoSize, useStickerUrl } from '../stickers/images'
import { insertPhoto, photoToSticker, placeImageFile, usePlacing } from '../stickers/placing'
import { StickerPlacer, type PlacedSticker } from '../stickers/StickerPlacer'
import { usePen } from '../../store/pen'

/**
 * Cara de afuera de la tapa: color o imagen, el elástico, la etiqueta y los stickers.
 * Todo se mide relativo a la tapa (los textos en `cqw`), así se ve igual en la tapa
 * grande, en la animación de abrir y cerrar, y en cualquier tamaño.
 * `ink`: lo escrito sobre la tapa, encima de todo (en la tapa de verdad lo dibuja el motor).
 */
export function CoverFace({
  notebook,
  back = false,
  ink,
  res
}: {
  notebook: Notebook
  back?: boolean
  ink?: Page | null
  /** Resolución de la tinta (px por mm); sin ella, la del tamaño en pantalla. */
  res?: number
}) {
  const image = useStickerUrl(notebook.cover.image)
  return (
    <div className={`cover-face ${back ? 'back' : ''}`} style={{ backgroundColor: notebook.cover.color }}>
      {image && <div className="cover-image" style={{ backgroundImage: `url("${image}")` }} />}
      <div className="cover-gloss" />
      <span className="cover-band" />
      {!back && (
        <>
          <span className="cover-label">
            <strong>{notebook.title}</strong>
            <small>{notebook.pages.length} hojas</small>
          </span>
          {(notebook.cover.stickers ?? []).map((s) => (
            <CoverSticker key={s.id} s={s} />
          ))}
          {ink && <InkOverlay page={ink} res={res} />}
        </>
      )}
    </div>
  )
}

/**
 * Tinta (y stickers) de una hoja sobre un canvas transparente que ocupa a su padre.
 * Para las caras de la tapa en la animación de abrir y cerrar.
 */
export function InkOverlay({ page, res }: { page: Page; res?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const c = ref.current
    if (!c) return
    const draw = () => {
      const k = res ?? Math.max(1, (c.clientWidth / A4.w) * (window.devicePixelRatio || 1))
      c.width = Math.max(1, Math.round(A4.w * k))
      c.height = Math.max(1, Math.round(A4.h * k))
      const ctx = c.getContext('2d')!
      ctx.setTransform(k, 0, 0, k, 0, 0)
      drawContent(ctx, page, null)
    }
    draw()
    return onStickerLoaded(draw)
  }, [page, res])
  if (!page.strokes.length && !page.stickers?.length) return null
  return <canvas className="layer" ref={ref} />
}

function CoverSticker({ s }: { s: Sticker }) {
  const url = useStickerUrl(imageKey(s))
  // Una foto lleva su borde blanco: se calcula con el tamaño real de la imagen.
  const [pad, setPad] = useState<string | undefined>(undefined)
  if (!url) return null
  const photo = s.kind === 'photo'
  return (
    <img
      className={`cover-sticker ${photo ? 'photo' : ''}`}
      data-sticker={s.id}
      src={url}
      alt=""
      draggable={false}
      onLoad={(e) => {
        if (!photo) return
        const img = { width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight }
        const full = photoSize(img)
        // El padding en % se mide siempre sobre el ancho de la tapa.
        const bx = (s.w * photoBorder(img)) / full.width
        const by = (s.h * photoBorder(img)) / full.height
        setPad(`${(by / A4.w) * 100}% ${(bx / A4.w) * 100}%`)
      }}
      style={{
        padding: pad,
        left: `${(s.x / A4.w) * 100}%`,
        top: `${(s.y / A4.h) * 100}%`,
        width: `${(s.w / A4.w) * 100}%`,
        height: `${(s.h / A4.h) * 100}%`,
        transform: `translate(-50%, -50%) rotate(${s.rotation}rad)`
      }}
    />
  )
}

interface StageProps {
  notebook: Notebook
  /** Lo escrito sobre la tapa (una hoja aparte, ver `COVER_PAGES`); `null` mientras se lee. */
  front: Page | null
  onOpen: () => void
  /** La libreta cambió (imagen o stickers de la tapa): guardarla. */
  onChange: (nb: Notebook) => void
  /** Se escribió o borró sobre la tapa: guardarla. */
  onPageChange: (page: Page) => void
  onEngine: (engine: InkEngine | null) => void
}

/**
 * La libreta cerrada. Un toque (o →) la abre; arrastrar con una herramienta de tinta
 * escribe sobre la tapa (con la mano, un clic la abre). Se le pueden pegar stickers
 * (Ctrl+V, arrastrar una imagen o desde la biblioteca) y cambiar la imagen con clic derecho.
 */
export function CoverStage({ notebook, front, onOpen, onChange, onPageChange, onEngine }: StageProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const coverRef = useRef<HTMLButtonElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const baseRef = useRef<HTMLCanvasElement>(null)
  const inkRef = useRef<HTMLCanvasElement>(null)
  const liveGroupRef = useRef<HTMLDivElement>(null)
  const liveStableRef = useRef<HTMLCanvasElement>(null)
  const liveTailRef = useRef<HTMLCanvasElement>(null)
  const cursorRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<InkEngine | null>(null)
  const placing = usePlacing((s) => s.placing)
  const mode = useTools((s) => s.mode)
  const inking = mode !== 'hand' && !placing
  const nbRef = useRef(notebook)
  nbRef.current = notebook
  const cb = useRef({ onOpen, onPageChange })
  cb.current = { onOpen, onPageChange }

  // ── Tinta sobre la tapa ────────────────────────────
  // El motor vive dentro de la tapa: su vista es la tapa misma (1 mm = ancho / 210).
  const coverScale = useCallback(() => (coverRef.current?.clientWidth ?? A4.w) / A4.w, [])
  const inkCursor = useInkCursor(coverRef, cursorRef, coverScale)
  const updateCursor = inkCursor.update

  useLayoutEffect(() => {
    if (!front) return
    const host = coverRef.current!
    const layers = {
      base: baseRef.current!,
      ink: inkRef.current!,
      liveGroup: liveGroupRef.current!,
      stable: liveStableRef.current!,
      tail: liveTailRef.current!
    }
    const engine = new InkEngine(host, layers, [{ page: front, x: 0 }], currentToolState, (page) => {
      useTools.getState().setCanUndo(engine.canUndo)
      cb.current.onPageChange(page)
    })
    engine.bare = true
    engine.onTap = () => cb.current.onOpen()
    const detach = engine.attach()
    useTools.getState().setCanUndo(false)
    engineRef.current = engine
    engine.enabled = useTools.getState().mode !== 'hand' && !usePlacing.getState().placing
    onEngine(engine)
    engine.setRange(0, A4.w)
    const sync = () => {
      const s = host.clientWidth / A4.w
      engine.setCamera({ s, r: 0, tx: 0, ty: 0 }, true)
      engine.setSize(host.clientWidth, host.clientHeight)
      updateCursor()
    }
    sync()
    const ro = new ResizeObserver(sync)
    ro.observe(host)
    return () => {
      ro.disconnect()
      detach()
      engineRef.current = null
      onEngine(null)
    }
  }, [front, onEngine, updateCursor])

  useEffect(() => {
    if (engineRef.current) engineRef.current.enabled = inking
  }, [inking])

  /** mm de la tapa → px del escenario (la tapa no gira ni se mueve). */
  const camera = useCallback((): Camera => {
    const stage = stageRef.current!.getBoundingClientRect()
    const c = coverRef.current!.getBoundingClientRect()
    return { s: c.width / A4.w, r: 0, tx: c.left - stage.left, ty: c.top - stage.top }
  }, [])
  const subscribe = useCallback((cb: () => void) => {
    const ro = new ResizeObserver(cb)
    ro.observe(stageRef.current!)
    return () => ro.disconnect()
  }, [])
  const toCover = (clientX: number, clientY: number) => {
    const stage = stageRef.current!.getBoundingClientRect()
    return toWorld(camera(), clientX - stage.left, clientY - stage.top)
  }

  useEffect(() => {
    usePlacing.setState({ available: true })
    return () => usePlacing.setState({ available: false, placing: null })
  }, [])

  // Pegar una imagen del portapapeles sobre la tapa.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (useDialog.getState().dialog || usePlacing.getState().libraryOpen) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.kind === 'file' && i.type.startsWith('image/'))
      const file = item?.getAsFile()
      if (!file) return
      e.preventDefault()
      void placeImageFile(file, { x: A4.w / 2, y: A4.h / 2 })
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  const confirmSticker = (file: string, kind: 'photo' | undefined, s: PlacedSticker): boolean => {
    if (s.x < 0 || s.x > A4.w || s.y < 0 || s.y > A4.h) {
      notify(kind === 'photo' ? 'Poné el centro de la foto sobre la tapa' : 'Poné el centro del sticker sobre la tapa')
      return false
    }
    const nb = nbRef.current
    const sticker: Sticker = {
      id: crypto.randomUUID(),
      ...(kind ? { kind } : {}),
      file,
      x: round2(s.x),
      y: round2(s.y),
      w: round2(s.w),
      h: round2(s.h),
      rotation: Math.round(s.rotation * 1000) / 1000,
      createdAt: Date.now()
    }
    usePlacing.setState({ placing: null })
    onChange({ ...nb, cover: { ...nb.cover, stickers: [...(nb.cover.stickers ?? []), sticker] } })
    return true
  }

  const setImage = (image: string | undefined) => {
    const nb = nbRef.current
    const cover = { ...nb.cover }
    if (image) cover.image = image
    else delete cover.image
    onChange({ ...nb, cover })
  }

  const pickImage = async (file: File | undefined) => {
    if (!file) return
    try {
      setImage(await saveCoverImage(file))
    } catch (e) {
      notify(`No se pudo usar la imagen: ${errorMessage(e)}`, 'error')
    }
  }

  const onContextMenu = (e: RMouseEvent) => {
    if (placing) return
    // El botón de abajo del lápiz llega como clic derecho: si tiene otra tarea, no abre el menú.
    if ((e.nativeEvent as PointerEvent).pointerType === 'pen' && usePen.getState().lower !== 'none') {
      e.preventDefault()
      return
    }
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-sticker]')?.dataset.sticker
    const hit = id ? (notebook.cover.stickers ?? []).find((x) => x.id === id) : undefined
    if (hit) {
      const remove = () => {
        const nb = nbRef.current
        onChange({ ...nb, cover: { ...nb.cover, stickers: (nb.cover.stickers ?? []).filter((x) => x.id !== hit.id) } })
      }
      openMenu(
        e,
        hit.kind === 'photo'
          ? [
              { label: 'Guardar como sticker', icon: <StickerIcon size={14} />, onClick: () => void photoToSticker(hit.file) },
              'separator',
              { label: 'Quitar foto', icon: <Eraser size={14} />, danger: true, onClick: remove }
            ]
          : [{ label: 'Arrancar sticker', icon: <Eraser size={14} />, danger: true, onClick: remove }]
      )
      return
    }
    openMenu(e, [
      { label: 'Imagen de tapa…', icon: <ImagePlus size={14} />, onClick: () => fileRef.current?.click() },
      ...(notebook.cover.image
        ? [{ label: 'Quitar la imagen', icon: <ImageOff size={14} />, onClick: () => setImage(undefined) }]
        : []),
      'separator',
      {
        label: 'Pegar un sticker…',
        icon: <StickerIcon size={14} />,
        onClick: () => usePlacing.setState({ libraryOpen: true })
      },
      { label: 'Insertar foto…', icon: <BookImage size={14} />, onClick: () => void insertPhoto() }
    ])
  }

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
    void placeImageFile(file, toCover(e.clientX, e.clientY))
  }

  return (
    <div
      className={`cover-stage ${placing ? 'placing' : ''} ${inking ? 'inking' : ''} ${inking && inkCursor.shown ? 'hide-cursor' : ''}`}
      ref={stageRef}
      onContextMenu={onContextMenu}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <button
        className="cover"
        ref={coverRef}
        // Con tinta, abre el toque que detecta el motor (arrastrar escribe); con la mano, el clic.
        onClick={inking || placing ? undefined : onOpen}
        title={
          placing
            ? undefined
            : inking
              ? 'Tocá para abrir (→) · arrastrá para escribir en la tapa · clic derecho: imagen y stickers'
              : 'Abrir (→) · clic derecho: imagen y stickers'
        }
      >
        <CoverFace notebook={notebook} />
        <div className="cover-ink">
          <canvas className="layer" ref={baseRef} />
          <canvas className="layer" ref={inkRef} />
          <div className="layer live-group" ref={liveGroupRef}>
            <canvas className="layer" ref={liveStableRef} />
            <canvas className="layer" ref={liveTailRef} />
          </div>
        </div>
        <div
          className={`eraser-cursor ${inkCursor.ring ? 'ink-ring' : ''}`}
          ref={cursorRef}
          style={{ display: inking && inkCursor.shown ? 'block' : 'none' }}
        />
      </button>
      {placing && (
        <StickerPlacer
          key={(placing.kind ?? '') + placing.file + (placing.at ? `${placing.at.x},${placing.at.y}` : '')}
          file={placing.file}
          kind={placing.kind}
          at={placing.at ?? { x: A4.w / 2, y: A4.h / 2 }}
          getCamera={camera}
          subscribe={subscribe}
          onConfirm={(s) => confirmSticker(placing.file, placing.kind, s)}
          onCancel={() => usePlacing.setState({ placing: null })}
        />
      )}
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        hidden
        onChange={(e) => {
          void pickImage(e.target.files?.[0])
          e.target.value = ''
        }}
      />
    </div>
  )
}

/**
 * Guarda una imagen elegida para la tapa y devuelve su clave (`photo:<archivo>`). Va con las
 * fotos (`.huella/photos/`), no en la biblioteca: una tapa no es un sticker.
 */
export async function saveCoverImage(file: File): Promise<string> {
  const ext = (file.type.split('/')[1] ?? file.name.split('.').pop() ?? '').toLowerCase().replace('jpeg', 'jpg')
  if (!(STICKER_EXTS as readonly string[]).includes(ext)) throw new Error('tiene que ser PNG, JPG, WebP o GIF')
  return `photo:${await api.photos.save(new Uint8Array(await file.arrayBuffer()), ext)}`
}
