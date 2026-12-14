import { useState } from 'react'
import type { NewNotebookOptions } from '@shared/types'
import { Modal } from '../../ui/Modal'
import { PAPER_COLORS, TEMPLATES } from '../templates/templates'

export const COVER_COLORS = ['#2f3e46', '#3d5a80', '#6b4e9b', '#8c2f39', '#c05621', '#2f6f4f', '#b08d57', '#1f1d1b']

/**
 * Al crear una libreta solo se elige la tapa. Las hojas nacen con valores por defecto;
 * la plantilla y el color de cada hoja se cambian después, desde la hoja misma.
 */
const DEFAULTS = { template: TEMPLATES[1].ref, paperColor: PAPER_COLORS[0].value, pageCount: 48 }

export function NewNotebookDialog({ onDone }: { onDone: (v: NewNotebookOptions | null) => void }) {
  const [title, setTitle] = useState('')
  const [coverColor, setCover] = useState(COVER_COLORS[1])

  const submit = () => title.trim() && onDone({ title: title.trim(), coverColor, ...DEFAULTS })

  return (
    <Modal
      title="Nueva libreta"
      width={460}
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
        <div className="mini-cover" style={{ background: coverColor }}>
          <span className="mini-cover-band" />
          <span className="mini-cover-label">{title.trim() || 'Sin nombre'}</span>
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
            <span>Tapa</span>
            <div className="swatches">
              {COVER_COLORS.map((c) => (
                <button
                  key={c}
                  className={`cover-swatch ${c === coverColor ? 'active' : ''}`}
                  style={{ background: c }}
                  onClick={() => setCover(c)}
                  aria-label={c}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </Modal>
  )
}
