import { useSaveStatus } from '../features/notebook/saver'
import { useVault } from '../store/vault'

const SAVE_LABEL = { saved: 'Guardado', pending: 'Sin guardar…', saving: 'Guardando…', error: 'Error al guardar' } as const

export function StatusBar() {
  const location = useVault((s) => s.location)
  const status = useSaveStatus((s) => s.status)
  return (
    <footer className="statusbar">
      <span>{location}</span>
      <span className={`save-dot ${status}`} />
      <span>{SAVE_LABEL[status]}</span>
    </footer>
  )
}
