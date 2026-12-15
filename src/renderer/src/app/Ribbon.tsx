import { BookImage, BookPlus, Command, Files, FolderPlus, Keyboard, LibraryBig, Moon, PenTool, Sticker, Sun } from 'lucide-react'
import { usePen } from '../store/pen'
import { toggleTheme, useTheme } from '../store/theme'
import { useCommands, useHints } from '../store/commands'
import { insertPhoto, usePlacing } from '../features/stickers/placing'
import { closeVault, newFolder, newNotebook } from '../store/actions'
import { useVault } from '../store/vault'

/** Columna de íconos a la izquierda, como la "ribbon" de Obsidian. */
export function Ribbon() {
  const explorerOpen = useVault((s) => s.explorerOpen)
  const hint = useHints()
  const theme = useTheme((s) => s.theme)
  return (
    <nav className="ribbon">
      <button
        className={`ribbon-btn ${explorerOpen ? 'active' : ''}`}
        title={'Explorador' + hint('view.explorer')}
        onClick={() => useVault.setState({ explorerOpen: !explorerOpen })}
      >
        <Files size={18} />
      </button>
      <button className="ribbon-btn" title={'Nueva libreta' + hint('notebook.new')} onClick={() => newNotebook()}>
        <BookPlus size={18} />
      </button>
      <button className="ribbon-btn" title={'Nueva carpeta' + hint('folder.new')} onClick={() => newFolder()}>
        <FolderPlus size={18} />
      </button>
      <button
        className="ribbon-btn"
        title={'Stickers' + hint('stickers.library')}
        onClick={() => usePlacing.setState({ libraryOpen: true })}
      >
        <Sticker size={18} />
      </button>
      <button className="ribbon-btn" title={'Insertar foto' + hint('photos.insert')} onClick={() => void insertPhoto()}>
        <BookImage size={18} />
      </button>
      <button
        className="ribbon-btn"
        title={'Paleta de comandos' + hint('app.palette')}
        onClick={() => useCommands.setState({ paletteOpen: true })}
      >
        <Command size={18} />
      </button>
      <div className="ribbon-spacer" />
      <button
        className="ribbon-btn"
        title={(theme === 'day' ? 'Pasar al tema noche' : 'Pasar al tema día') + hint('view.theme')}
        onClick={toggleTheme}
      >
        {theme === 'day' ? <Moon size={18} /> : <Sun size={18} />}
      </button>
      <button className="ribbon-btn" title={'Lápiz (tableta)' + hint('app.pen')} onClick={() => usePen.setState({ open: true })}>
        <PenTool size={18} />
      </button>
      <button
        className="ribbon-btn"
        title={'Atajos de teclado' + hint('app.shortcuts')}
        onClick={() => useCommands.setState({ shortcutsOpen: true })}
      >
        <Keyboard size={18} />
      </button>
      <button className="ribbon-btn" title={'Cambiar de vault' + hint('vault.switch')} onClick={() => closeVault()}>
        <LibraryBig size={18} />
      </button>
    </nav>
  )
}
