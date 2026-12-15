import { useEffect, useState } from 'react'
import { Folder, FolderOpen } from 'lucide-react'
import { api } from '../api'
import { openVault, pickVault } from '../store/actions'

export function Welcome() {
  const [recent, setRecent] = useState<string[]>([])
  useEffect(() => {
    api.vault.recent().then(setRecent)
  }, [])

  return (
    <div className="welcome">
      <div className="welcome-card">
        <h1>Huella</h1>
        <p className="muted">Tus libretas viven en una carpeta (un vault). Elegí una existente o creá una nueva.</p>
        <button className="btn primary big" onClick={() => pickVault()}>
          <FolderOpen size={16} /> Abrir o crear un vault
        </button>
        {recent.length > 0 && (
          <div className="recent">
            <div className="recent-title">Recientes</div>
            {recent.map((r) => (
              <button key={r} className="recent-item" onClick={() => openVault(r)} title={r}>
                <Folder size={15} className="recent-icon" />
                <span className="recent-text">
                  <strong>{r.split(/[\\/]/).pop()}</strong>
                  <span>{r}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
