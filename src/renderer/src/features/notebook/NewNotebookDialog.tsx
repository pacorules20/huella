import { useState } from 'react'
import type { NewNotebookOptions } from '@shared/types'
import { Modal } from '../../ui/Modal'
import { PageTemplate } from '../templates/PageTemplate'
import { PAPER_COLORS, TEMPLATES } from '../templates/templates'

export const COVER_COLORS = ['#2f3e46', '#3d5a80', '#6b4e9b', '#8c2f39', '#c05621', '#2f6f4f', '#b08d57', '#1f1d1b']
const PAGE_COUNTS = [24, 48, 96]

export function NewNotebookDialog({ onDone }: { onDone: (v: NewNotebookOptions | null) => void }) {
  const [title, setTitle] = useState('')
  const [coverColor, setCover] = useState(COVER_COLORS[1])
  const [template, setTemplate] = useState(TEMPLATES[1])
  const [paperColor, setPaper] = useState<string>(PAPER_COLORS[0].value)
  const [pageCount, setCount] = useState(48)

  const submit = () => title.trim() && onDone({ title: title.trim(), coverColor, template: template.ref, paperColor, pageCount })

  return (
    <Modal
      title="Nueva libreta"
      width={560}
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

      <div className="field">
        <span>Hoja por defecto</span>
        <div className="template-grid">
          {TEMPLATES.map((t) => (
            <button
              key={t.id}
              className={`template-card ${t.id === template.id ? 'active' : ''}`}
              onClick={() => setTemplate(t)}
            >
              <PageTemplate template={t.ref} paperColor={paperColor} className="template-thumb" />
              <span>{t.name}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="field-row">
        <div className="field">
          <span>Papel</span>
          <div className="segmented">
            {PAPER_COLORS.map((p) => (
              <button key={p.value} className={p.value === paperColor ? 'active' : ''} onClick={() => setPaper(p.value)}>
                <i style={{ background: p.value }} />
                {p.name}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span>Hojas</span>
          <div className="segmented">
            {PAGE_COUNTS.map((n) => (
              <button key={n} className={n === pageCount ? 'active' : ''} onClick={() => setCount(n)}>
                {n}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  )
}
