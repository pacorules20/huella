import type { Notebook } from '@shared/types'

/** La libreta cerrada. Un clic (o →) la abre. */
export function Cover({ notebook, onOpen }: { notebook: Notebook; onOpen: () => void }) {
  return (
    <div className="cover-stage">
      <button className="cover" style={{ background: notebook.cover.color }} onClick={onOpen} title="Abrir (→)">
        <span className="cover-band" />
        <span className="cover-label">
          <strong>{notebook.title}</strong>
          <small>{notebook.pages.length} hojas</small>
        </span>
      </button>
    </div>
  )
}
