import { useRef, useState } from 'react'
import { ImagePlus } from 'lucide-react'
import type { NewNotebookOptions } from '@shared/types'
import { Modal } from '../../ui/Modal'
import { PAPER_COLORS, paperName, TEMPLATES } from '../templates/templates'
import { PageTemplate } from '../templates/PageTemplate'
import { errorMessage } from '../../api'
import { notify } from '../../store/ui'
import { useStickerUrl } from '../stickers/images'
import { saveCoverImage } from './Cover'

export const COVER_COLORS = ['#2f3e46', '#3d5a80', '#6b4e9b', '#8c2f39', '#c05621', '#2f6f4f', '#b08d57', '#1f1d1b']

/**
 * Al crear una libreta se elige la tapa y el color de las hojas. La plantilla nace
 * cuadriculada; plantilla y color se pueden cambiar después en cada hoja.
 */
const DEFAULTS = { template: TEMPLATES[1].ref, pageCount: 48 }

export function NewNotebookDialog({ onDone }: { onDone: (v: NewNotebookOptions | null) => void }) {
  const [title, setTitle] = useState('')
  const [coverColor, setCover] = useState(COVER_COLORS[1])
  const [paperColor, setPaper] = useState<string>(PAPER_COLORS[0].value)
  /** Imagen propia para la tapa (ya guardada en la biblioteca); el color queda para el interior. */
  const [coverImage, setCoverImage] = useState<string | undefined>()
  const imageUrl = useStickerUrl(coverImage)
  const fileRef = useRef<HTMLInputElement>(null)

  const pickImage = async (file: File | undefined) => {
    if (!file) return
    try {
      setCoverImage(await saveCoverImage(file))
    } catch (e) {
      notify(`No se pudo usar la imagen: ${errorMessage(e)}`, 'error')
    }
  }

  const submit = () =>
    title.trim() && onDone({ title: title.trim(), coverColor, coverImage, paperColor, ...DEFAULTS })

  return (
    <Modal
      title="Nueva libreta"
      width={500}
      onClose={() => onDone(null)}
      footer={
        <>
          <button className="btn" onClick={() => onDone(null)}>
            Cancelar
          </button>
          <button className="btn primary" disabled={!title.trim()} onClick={submit}>
            Crear libreta
          </button>
        </>
      }
    >
      <div className="new-notebook">
        <div className="mini-book">
          <div className="mini-cover" style={{ background: coverColor }}>
            {imageUrl && <span className="mini-cover-image" style={{ backgroundImage: `url("${imageUrl}")` }} />}
            <span className="mini-cover-band" />
            <span className="mini-cover-label">{title.trim() || 'Sin nombre'}</span>
          </div>
          {/* Una hoja de muestra que asoma detrás de la tapa, con el color elegido. */}
          <div className="mini-page" style={{ background: paperColor }}>
            <PageTemplate template={TEMPLATES[1].ref} paperColor={paperColor} className="mini-page-template" />
          </div>
        </div>
        <div className="new-notebook-fields">
          <label className="field">
            <span>Nombre</span>
            <input
              className="input"
              autoFocus
              placeholder="Bocetos, Charlas, Diario…"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
            />
          </label>
          <div className="field">
            <span>Tapa{coverImage ? ' · imagen propia (el color va por dentro)' : ''}</span>
            <div className="swatches">
              {COVER_COLORS.map((c) => (
                <button
                  key={c}
                  className={`cover-swatch ${c === coverColor && !coverImage ? 'active' : ''}`}
                  style={{ background: c }}
                  onClick={() => {
                    setCover(c)
                    setCoverImage(undefined)
                  }}
                  aria-label={c}
                />
              ))}
              <button
                className={`cover-swatch cover-pick ${coverImage ? 'active' : ''}`}
                style={imageUrl ? { backgroundImage: `url("${imageUrl}")` } : undefined}
                onClick={() => fileRef.current?.click()}
                title="Elegir una imagen para la tapa"
                aria-label="Elegir una imagen para la tapa"
              >
                {!imageUrl && <ImagePlus size={14} />}
              </button>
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
          </div>
          <div className="field">
            <span>Hojas · {paperName(paperColor)}</span>
            <div className="swatches">
              {PAPER_COLORS.map((p) => (
                <button
                  key={p.value}
                  className={`paper-swatch ${p.value === paperColor ? 'active' : ''}`}
                  style={{ background: p.value }}
                  onClick={() => setPaper(p.value)}
                  title={p.name}
                  aria-label={p.name}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  )
}
