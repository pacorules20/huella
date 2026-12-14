import { BookPlus, Files, FolderPlus, LibraryBig } from 'lucide-react'
import { closeVault, newFolder, newNotebook } from '../store/actions'
import { useVault } from '../store/vault'

/** Columna de íconos a la izquierda, como la "ribbon" de Obsidian. */
export function Ribbon() {
  const explorerOpen = useVault((s) => s.explorerOpen)
  return (
    <nav className="ribbon">
      <button
        className={`ribbon-btn ${explorerOpen ? 'active' : ''}`}
        title="Explorador (Ctrl+B)"
        onClick={() => useVault.setState({ explorerOpen: !explorerOpen })}
      >
        <Files size={18} />
      </button>
      <button className="ribbon-btn" title="Nueva libreta (Ctrl+N)" onClick={() => newNotebook()}>
        <BookPlus size={18} />
      </button>
      <button className="ribbon-btn" title="Nueva carpeta" onClick={() => newFolder()}>
        <FolderPlus size={18} />
      </button>
      <div className="ribbon-spacer" />
      <button className="ribbon-btn" title="Cambiar de vault" onClick={() => closeVault()}>
        <LibraryBig size={18} />
      </button>
    </nav>
  )
}
