import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { NewNotebookDialog } from '../features/notebook/NewNotebookDialog'
import { TemplateEditor } from '../features/templates/TemplateEditor'
import { useDialog, useMenu, useToasts, type Dialog } from '../store/ui'
import { Modal } from './Modal'

/** Diálogos, menú contextual y avisos: todo lo que flota sobre la app. */
export function Overlays() {
  const dialog = useDialog((s) => s.dialog)
  return (
    <>
      {dialog?.kind === 'prompt' && <PromptDialog dialog={dialog} />}
      {dialog?.kind === 'confirm' && <ConfirmDialog dialog={dialog} />}
      {dialog?.kind === 'newNotebook' && <NewNotebookDialog onDone={dialog.resolve} />}
      {dialog?.kind === 'template' && <TemplateEditor dialog={dialog} />}
      <ContextMenu />
      <Toasts />
    </>
  )
}

function PromptDialog({ dialog }: { dialog: Extract<Dialog, { kind: 'prompt' }> }) {
  const [value, setValue] = useState(dialog.value)
  const submit = () => value.trim() && dialog.resolve(value.trim())
  return (
    <Modal
      title={dialog.title}
      onClose={() => dialog.resolve(null)}
      footer={
        <>
          <button className="btn" onClick={() => dialog.resolve(null)}>
            Cancelar
          </button>
          <button className="btn primary" disabled={!value.trim()} onClick={submit}>
            {dialog.confirmLabel}
          </button>
        </>
      }
    >
      <input
        className="input"
        autoFocus
        value={value}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
      />
    </Modal>
  )
}

function ConfirmDialog({ dialog }: { dialog: Extract<Dialog, { kind: 'confirm' }> }) {
  return (
    <Modal
      title={dialog.title}
      onClose={() => dialog.resolve(false)}
      footer={
        <>
          <button className="btn" onClick={() => dialog.resolve(false)}>
            Cancelar
          </button>
          <button className={`btn ${dialog.danger ? 'danger' : 'primary'}`} autoFocus onClick={() => dialog.resolve(true)}>
            {dialog.confirmLabel}
          </button>
        </>
      }
    >
      <p className="modal-text">{dialog.message}</p>
    </Modal>
  )
}

function ContextMenu() {
  const menu = useMenu((s) => s.menu)
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x: 0, y: 0 })

  // Que el menú no se salga de la ventana.
  useLayoutEffect(() => {
    if (!menu || !ref.current) return
    const r = ref.current.getBoundingClientRect()
    setPos({
      x: Math.min(menu.x, window.innerWidth - r.width - 6),
      y: Math.min(menu.y, window.innerHeight - r.height - 6)
    })
  }, [menu])

  useEffect(() => {
    if (!menu) return
    const close = () => useMenu.setState({ menu: null })
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', onKey)
    window.addEventListener('blur', close)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('blur', close)
    }
  }, [menu])

  if (!menu) return null
  return (
    <div className="menu" ref={ref} style={{ left: pos.x, top: pos.y }} onPointerDown={(e) => e.stopPropagation()}>
      {menu.items.map((item, i) =>
        item === 'separator' ? (
          <div key={i} className="menu-sep" />
        ) : (
          <button
            key={i}
            className={`menu-item ${item.danger ? 'danger' : ''}`}
            disabled={item.disabled}
            onClick={() => {
              useMenu.setState({ menu: null })
              item.onClick()
            }}
          >
            <span className="menu-icon">{item.icon}</span>
            {item.label}
          </button>
        )
      )}
    </div>
  )
}

function Toasts() {
  const toasts = useToasts((s) => s.toasts)
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          {t.message}
        </div>
      ))}
    </div>
  )
}
