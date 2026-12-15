import { useState } from 'react'
import {
  customOptions,
  customRef,
  SPACING,
  type CustomOptions,
  type CustomPattern
} from '@shared/customTemplate'
import { errorMessage } from '../../api'
import { askConfirm, notify, type Dialog } from '../../store/ui'
import { removeTemplate, saveTemplate } from '../../store/templates'
import { Modal } from '../../ui/Modal'
import { PageTemplate } from './PageTemplate'

const PATTERNS: { id: CustomPattern; name: string }[] = [
  { id: 'lines', name: 'Renglones' },
  { id: 'grid', name: 'Cuadrícula' },
  { id: 'dots', name: 'Puntos' },
  { id: 'none', name: 'Lisa' }
]

/**
 * Armar una plantilla propia: una trama, sus márgenes y dos líneas opcionales, con una
 * hoja de muestra que se actualiza en vivo. Se guarda en la biblioteca del vault y se
 * aplica a la hoja desde la que se abrió.
 */
export function TemplateEditor({ dialog }: { dialog: Extract<Dialog, { kind: 'template' }> }) {
  const [o, setO] = useState<CustomOptions>(() => customOptions(dialog.initial.ref))
  const [busy, setBusy] = useState(false)
  const set = <K extends keyof CustomOptions>(k: K, v: CustomOptions[K]) => setO((p) => ({ ...p, [k]: v }))
  const name = o.name.trim()

  const submit = async () => {
    if (!name || busy) return
    setBusy(true)
    try {
      const id = dialog.editing ? dialog.initial.id : ''
      dialog.resolve(await saveTemplate({ id, name, ref: customRef({ ...o, name }) }))
    } catch (e) {
      notify(`No se pudo guardar la plantilla: ${errorMessage(e)}`, 'error')
      setBusy(false)
    }
  }

  const remove = async () => {
    const ok = await askConfirm(
      `Borrar «${dialog.initial.name}»`,
      'Se quita de la biblioteca. Las hojas que ya la usan la conservan tal cual.',
      'Borrar plantilla',
      true
    )
    // El confirm reemplazó a este diálogo: se cierra de todas formas.
    if (ok) await removeTemplate(dialog.initial.id).catch((e) => notify(errorMessage(e), 'error'))
    dialog.resolve(null)
  }

  const pattern = o.pattern !== 'none'

  return (
    <Modal
      title={dialog.editing ? 'Editar plantilla' : 'Nueva plantilla'}
      width={560}
      onClose={() => dialog.resolve(null)}
      footer={
        <>
          {dialog.editing && (
            <button className="btn tpl-delete" onClick={remove}>
              Borrar
            </button>
          )}
          <button className="btn" onClick={() => dialog.resolve(null)}>
            Cancelar
          </button>
          <button className="btn primary" disabled={!name || busy} onClick={submit}>
            Guardar y usar
          </button>
        </>
      }
    >
      <div className="tpl-editor">
        <div className="tpl-preview" style={{ background: dialog.paperColor }}>
          <PageTemplate template={customRef(o)} paperColor={dialog.paperColor} className="mini-page-template" />
        </div>
        <div className="tpl-fields">
          <label className="field">
            <span>Nombre</span>
            <input
              className="input"
              autoFocus
              value={o.name}
              maxLength={60}
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => set('name', e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && submit()}
            />
          </label>
          <div className="field">
            <span>Trama</span>
            <div className="tpl-seg" role="radiogroup">
              {PATTERNS.map((p) => (
                <button
                  key={p.id}
                  role="radio"
                  aria-checked={o.pattern === p.id}
                  className={o.pattern === p.id ? 'active' : ''}
                  onClick={() => set('pattern', p.id)}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>
          {pattern && (
            <Slider
              label="Separación"
              value={o.spacing}
              min={SPACING.min}
              max={SPACING.max}
              step={0.5}
              onChange={(v) => set('spacing', v)}
            />
          )}
          <div className="field">
            <span>Márgenes de la trama (mm)</span>
            <div className="tpl-margins">
              <MmInput label="Arriba" value={o.mt} onChange={(v) => set('mt', v)} />
              <MmInput label="Abajo" value={o.mb} onChange={(v) => set('mb', v)} />
              <MmInput label="Izq." value={o.ml} onChange={(v) => set('ml', v)} />
              <MmInput label="Der." value={o.mr} onChange={(v) => set('mr', v)} />
            </div>
          </div>
          <Slider
            label="Línea de margen"
            value={o.marginLine}
            min={0}
            max={80}
            step={1}
            off="sin línea"
            onChange={(v) => set('marginLine', v)}
          />
          <Slider
            label="Línea de encabezado"
            value={o.header}
            min={0}
            max={80}
            step={1}
            off="sin línea"
            onChange={(v) => set('header', v)}
          />
          {dialog.editing && <p className="tpl-hint">Los cambios se aplican a esta hoja y a las que la elijas después.</p>}
        </div>
      </div>
    </Modal>
  )
}

function Slider(props: {
  label: string
  value: number
  min: number
  max: number
  step: number
  /** Texto cuando el valor es 0 (la opción está apagada). */
  off?: string
  onChange: (v: number) => void
}) {
  const { label, value, min, max, step, off, onChange } = props
  return (
    <label className="field">
      <span>
        {label} · <b>{off && value === 0 ? off : `${value} mm`}</b>
      </span>
      <input
        type="range"
        className="tpl-range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}

function MmInput({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="tpl-mm">
      <span>{label}</span>
      <input
        className="input"
        type="number"
        min={0}
        max={80}
        step={1}
        value={value}
        onChange={(e) => {
          const v = Number(e.target.value)
          if (Number.isFinite(v)) onChange(Math.min(80, Math.max(0, v)))
        }}
      />
    </label>
  )
}
