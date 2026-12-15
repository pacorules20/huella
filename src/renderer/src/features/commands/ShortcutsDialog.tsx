import { useEffect, useState } from 'react'
import { Plus, RotateCcw, X } from 'lucide-react'
import {
  COMMANDS,
  comboOf,
  commandWithKey,
  formatCombo,
  keysFor,
  resetAllKeys,
  setKeys,
  useCommands,
  useShortcuts,
  type CommandInfo
} from '../../store/commands'
import { notify } from '../../store/ui'
import { Modal } from '../../ui/Modal'

/** Lista de comandos con sus atajos, para cambiarlos. Se guardan en este equipo. */
export function ShortcutsDialog() {
  const open = useCommands((s) => s.shortcutsOpen)
  if (!open) return null
  return <Shortcuts />
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

function Shortcuts() {
  const overrides = useShortcuts((s) => s.overrides)
  const [filter, setFilter] = useState('')
  const [recording, setRecording] = useState<string | null>(null)
  const close = () => useCommands.setState({ shortcutsOpen: false })

  // Grabando: la próxima combinación de teclas es el atajo nuevo (Esc cancela, por el Modal).
  useEffect(() => {
    if (!recording) return
    const onKey = (e: KeyboardEvent) => {
      const combo = comboOf(e)
      if (!combo) return
      e.preventDefault()
      e.stopPropagation()
      const other = commandWithKey(combo, recording)
      if (other) {
        setKeys(
          other.id,
          keysFor(other.id).filter((k) => k !== combo)
        )
        notify(`${formatCombo(combo)} ya era de “${other.name}”: ahora es de este comando`)
      }
      setKeys(recording, [...keysFor(recording).filter((k) => k !== combo), combo])
      setRecording(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [recording])

  const q = norm(filter.trim())
  const shown = COMMANDS.filter(
    (c) => !q || norm(`${c.name} ${c.group}`).includes(q) || keysFor(c.id).some((k) => norm(formatCombo(k)).includes(q))
  )
  const groups = [...new Set(shown.map((c) => c.group))]

  return (
    <Modal
      title="Atajos de teclado"
      width={620}
      onClose={() => (recording ? setRecording(null) : close())}
      footer={
        <>
          <button className="btn" disabled={Object.keys(overrides).length === 0} onClick={resetAllKeys}>
            Restaurar todos
          </button>
          <span className="spacer" />
          <button className="btn primary" onClick={close}>
            Listo
          </button>
        </>
      }
    >
      <input
        className="input shortcuts-filter"
        autoFocus
        placeholder="Buscar un comando o un atajo…"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      <div className="shortcuts-list">
        {groups.map((g) => (
          <section key={g}>
            <h4 className="shortcuts-group">{g}</h4>
            {shown
              .filter((c) => c.group === g)
              .map((c) => (
                <Row
                  key={c.id}
                  command={c}
                  keys={overrides[c.id] ?? ('keys' in c ? [...c.keys] : [])}
                  changed={c.id in overrides}
                  recording={recording === c.id}
                  onRecord={() => setRecording(recording === c.id ? null : c.id)}
                />
              ))}
          </section>
        ))}
        {groups.length === 0 && <p className="muted">Ningún comando coincide.</p>}
      </div>
    </Modal>
  )
}

function Row({
  command,
  keys,
  changed,
  recording,
  onRecord
}: {
  command: CommandInfo
  keys: string[]
  changed: boolean
  recording: boolean
  onRecord: () => void
}) {
  return (
    <div className={`shortcut-row ${recording ? 'recording' : ''}`}>
      <span className="shortcut-name">{command.name}</span>
      <span className="shortcut-keys">
        {keys.map((k) => (
          <kbd key={k} className="shortcut-key">
            {formatCombo(k)}
            <button
              className="shortcut-remove"
              title="Quitar este atajo"
              onClick={() =>
                setKeys(
                  command.id,
                  keys.filter((x) => x !== k)
                )
              }
            >
              <X size={11} />
            </button>
          </kbd>
        ))}
        {recording && <kbd className="shortcut-key pending">Apretá las teclas… (Esc cancela)</kbd>}
        {!keys.length && !recording && <span className="shortcut-none">Sin atajo</span>}
      </span>
      <button className="icon-btn" title={recording ? 'Cancelar' : 'Agregar un atajo'} onClick={onRecord}>
        {recording ? <X size={14} /> : <Plus size={14} />}
      </button>
      <button
        className="icon-btn"
        title="Volver al atajo de siempre"
        style={{ visibility: changed ? 'visible' : 'hidden' }}
        onClick={() => setKeys(command.id, null)}
      >
        <RotateCcw size={13} />
      </button>
    </div>
  )
}
