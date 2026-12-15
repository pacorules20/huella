import { useCallback, useEffect, useRef, useState } from 'react'
import { ImagePlus } from 'lucide-react'
import { api, errorMessage } from '../../api'
import { notify } from '../../store/ui'
import { Modal } from '../../ui/Modal'
import { loadSticker } from './images'
import { startPlacing, usePlacing } from './placing'

/** Biblioteca de stickers del vault: elegir uno para pegarlo, o sumar imágenes nuevas. */
export function StickerLibrary() {
  const open = usePlacing((s) => s.libraryOpen)
  const close = useCallback(() => usePlacing.setState({ libraryOpen: false }), [])
  const [files, setFiles] = useState<string[] | null>(null)

  const refresh = useCallback(() => {
    api.stickers
      .list()
      .then(setFiles)
      .catch((e) => notify(errorMessage(e), 'error'))
  }, [])
  useEffect(() => {
    if (open) refresh()
  }, [open, refresh])

  if (!open) return null

  const importFiles = async () => {
    try {
      const added = await api.stickers.importFiles()
      if (added.length === 1) return startPlacing(added[0])
      refresh()
    } catch (e) {
      notify(`No se pudieron agregar: ${errorMessage(e)}`, 'error')
    }
  }

  return (
    <Modal
      title="Stickers"
      width={560}
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={importFiles}>
            <ImagePlus size={15} /> Agregar desde archivo…
          </button>
          <button className="btn" onClick={close}>
            Cerrar
          </button>
        </>
      }
    >
      <p className="modal-text">
        Los stickers quedan guardados para reusarlos en cualquier libreta: elegí uno para pegarlo en la hoja. Una vez
        pegado queda fijo; solo se puede arrancar (clic derecho). Una imagen de una sola vez va mejor como foto: pegala con{' '}
        <kbd>Ctrl+V</kbd>, arrastrala a la libreta o usá «Insertar foto».
      </p>
      {files && files.length === 0 && <div className="sticker-empty">La biblioteca está vacía</div>}
      {files && files.length > 0 && (
        <div className="sticker-grid">
          {files.map((f) => (
            <button key={f} className="sticker-cell" title="Pegar este sticker" onClick={() => startPlacing(f)}>
              <StickerPreview file={f} />
            </button>
          ))}
        </div>
      )}
    </Modal>
  )
}

function StickerPreview({ file }: { file: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let cancelled = false
    loadSticker(file)
      .then((bmp) => {
        const c = ref.current
        if (cancelled || !c) return
        const k = Math.min(1, 192 / Math.max(bmp.width, bmp.height))
        c.width = Math.max(1, Math.round(bmp.width * k))
        c.height = Math.max(1, Math.round(bmp.height * k))
        c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [file])
  return <canvas ref={ref} />
}
