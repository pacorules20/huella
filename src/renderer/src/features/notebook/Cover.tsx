import { useCallback, useEffect, useRef, type DragEvent, type MouseEvent as RMouseEvent } from 'react'
import { Eraser, ImagePlus, ImageOff, Sticker as StickerIcon } from 'lucide-react'
import { A4, STICKER_EXTS, type Notebook, type Sticker } from '@shared/types'
import { api, errorMessage } from '../../api'
import { notify, openMenu, useDialog } from '../../store/ui'
import { round2 } from '../ink/input'
import { toWorld, type Camera } from '../ink/InkEngine'
import { useStickerUrl } from '../stickers/images'
import { placeImageFile, usePlacing } from '../stickers/placing'
import { StickerPlacer, type PlacedSticker } from '../stickers/StickerPlacer'

/**
 * Cara de afuera de la tapa: color o imagen, el elástico, la etiqueta y los stickers.
 * Todo se mide relativo a la tapa (los textos en `cqw`), así se ve igual en la tapa
 * grande, en la animación de abrir y cerrar, y en cualquier tamaño.
 */
export function CoverFace({ notebook, back = false }: { notebook: Notebook; back?: boolean }) {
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
        </>
      )}
    </div>
  )
}

function CoverSticker({ s }: { s: Sticker }) {
  const url = useStickerUrl(s.file)
  if (!url) return null
  return (
    <img
      className="cover-sticker"
      data-sticker={s.id}
      src={url}
      alt=""
      draggable={false}
      style={{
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
  onOpen: () => void
  /** La libreta cambió (imagen o stickers de la tapa): guardarla. */
  onChange: (nb: Notebook) => void
}

/**
 * La libreta cerrada. Un clic (o →) la abre. Se le pueden pegar stickers (Ctrl+V,
 * arrastrar una imagen o desde la biblioteca) y cambiar la imagen con clic derecho.
 */
export function CoverStage({ notebook, onOpen, onChange }: StageProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const coverRef = useRef<HTMLButtonElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const placing = usePlacing((s) => s.placing)
  const nbRef = useRef(notebook)
  nbRef.current = notebook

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

  const confirmSticker = (file: string, s: PlacedSticker): boolean => {
    if (s.x < 0 || s.x > A4.w || s.y < 0 || s.y > A4.h) {
      notify('Poné el centro del sticker sobre la tapa')
      return false
    }
    const nb = nbRef.current
    const sticker: Sticker = {
      id: crypto.randomUUID(),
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
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-sticker]')?.dataset.sticker
    if (id) {
      openMenu(e, [
        {
          label: 'Arrancar sticker',
          icon: <Eraser size={14} />,
          danger: true,
          onClick: () => {
            const nb = nbRef.current
            onChange({ ...nb, cover: { ...nb.cover, stickers: (nb.cover.stickers ?? []).filter((x) => x.id !== id) } })
          }
        }
      ])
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
      }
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
      className={`cover-stage ${placing ? 'placing' : ''}`}
      ref={stageRef}
      onContextMenu={onContextMenu}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <button
        className="cover"
        ref={coverRef}
        onClick={placing ? undefined : onOpen}
        title={placing ? undefined : 'Abrir (→) · clic derecho: imagen y stickers'}
      >
        <CoverFace notebook={notebook} />
      </button>
      {placing && (
        <StickerPlacer
          key={placing.file + (placing.at ? `${placing.at.x},${placing.at.y}` : '')}
          file={placing.file}
          at={placing.at ?? { x: A4.w / 2, y: A4.h / 2 }}
          getCamera={camera}
          subscribe={subscribe}
          onConfirm={(s) => confirmSticker(placing.file, s)}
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

/** Guarda una imagen elegida para la tapa en la biblioteca del vault y devuelve su nombre. */
export async function saveCoverImage(file: File): Promise<string> {
  const ext = (file.type.split('/')[1] ?? file.name.split('.').pop() ?? '').toLowerCase().replace('jpeg', 'jpg')
  if (!(STICKER_EXTS as readonly string[]).includes(ext)) throw new Error('tiene que ser PNG, JPG, WebP o GIF')
  return api.stickers.save(new Uint8Array(await file.arrayBuffer()), ext)
}
