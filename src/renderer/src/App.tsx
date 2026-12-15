import { useEffect, useState } from 'react'
import { api } from './api'
import { Ribbon } from './app/Ribbon'
import { StatusBar } from './app/StatusBar'
import { TabBar } from './app/TabBar'
import { Welcome } from './app/Welcome'
import { Explorer } from './features/explorer/Explorer'
import { NotebookView } from './features/notebook/NotebookView'
import { flushSaves, hasPendingSaves } from './features/notebook/saver'
import { closeVault, newFolder, newNotebook, openVault, refreshTree } from './store/actions'
import { installShortcuts, useCommandHandlers, useCommands, useShortcutHint } from './store/commands'
import { usePlacing, insertPhoto } from './features/stickers/placing'
import { CommandPalette } from './features/commands/CommandPalette'
import { ShortcutsDialog } from './features/commands/ShortcutsDialog'
import { PenDialog } from './features/pen/PenDialog'
import { usePen } from './store/pen'
import { useDialog } from './store/ui'
import { toggleTheme } from './store/theme'
import { useVault, vaultState } from './store/vault'
import { Overlays } from './ui/Overlays'
import { StickerLibrary } from './features/stickers/StickerLibrary'

export function App() {
  const info = useVault((s) => s.info)
  const [booting, setBooting] = useState(true)

  // Como Obsidian: al arrancar se reabre el último vault.
  useEffect(() => {
    api.vault
      .recent()
      .then((recent) => (recent[0] ? openVault(recent[0]) : undefined))
      .finally(() => setBooting(false))
  }, [])

  useEffect(() => api.vault.onTreeChanged(() => void refreshTree()), [])

  // No cerrar la ventana con trazos sin escribir a disco.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!hasPendingSaves()) return
      e.preventDefault()
      e.returnValue = false
      void flushSaves().then(() => window.close())
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [])

  // Atajos de teclado: un solo escucha para toda la app (ver store/commands.ts).
  useEffect(
    () =>
      installShortcuts(() => {
        const c = useCommands.getState()
        const p = usePlacing.getState()
        // Con un diálogo abierto, las teclas son del diálogo.
        return !!useDialog.getState().dialog || c.paletteOpen || c.shortcutsOpen || p.libraryOpen || usePen.getState().open
      }),
    []
  )

  useCommandHandlers(() => {
    const hasVault = () => !!useVault.getState().info
    const switchTab = (dir: 1 | -1) => {
      const { tabs, activeTabId } = useVault.getState()
      if (tabs.length < 2) return
      const i = tabs.findIndex((t) => t.id === activeTabId)
      useVault.setState({ activeTabId: tabs[(i + dir + tabs.length) % tabs.length].id })
    }
    return [
      { id: 'app.palette', run: () => useCommands.setState({ paletteOpen: true }) },
      { id: 'app.shortcuts', run: () => useCommands.setState({ shortcutsOpen: true }) },
      { id: 'app.pen', run: () => usePen.setState({ open: true }) },
      {
        id: 'tool.cursor',
        run: () => usePen.setState((s) => ({ cursor: s.cursor === 'cross' ? 'circle' : 'cross' }))
      },
      { id: 'vault.switch', run: () => void closeVault(), enabled: hasVault },
      { id: 'notebook.new', run: () => void newNotebook(), enabled: hasVault },
      { id: 'folder.new', run: () => void newFolder(), enabled: hasVault },
      {
        id: 'tab.close',
        run: () => {
          const id = useVault.getState().activeTabId
          if (id) vaultState.closeTab(id)
        },
        enabled: () => !!useVault.getState().activeTabId
      },
      { id: 'tab.next', run: () => switchTab(1), enabled: () => useVault.getState().tabs.length > 1 },
      { id: 'tab.prev', run: () => switchTab(-1), enabled: () => useVault.getState().tabs.length > 1 },
      {
        id: 'view.explorer',
        run: () => useVault.setState((s) => ({ explorerOpen: !s.explorerOpen })),
        enabled: hasVault
      },
      { id: 'view.pages', run: () => useVault.setState((s) => ({ pagesOpen: !s.pagesOpen })), enabled: hasVault },
      { id: 'view.theme', run: toggleTheme },
      { id: 'stickers.library', run: () => usePlacing.setState({ libraryOpen: true }), enabled: hasVault },
      { id: 'photos.insert', run: () => void insertPhoto(), enabled: hasVault }
    ]
  })

  if (booting) return <div className="app" />

  return (
    <div className="app">
      {info ? <Workspace /> : <Welcome />}
      <CommandPalette />
      <ShortcutsDialog />
      <PenDialog />
      <Overlays />
    </div>
  )
}

function Workspace() {
  const explorerOpen = useVault((s) => s.explorerOpen)
  const tab = useVault((s) => s.tabs.find((t) => t.id === s.activeTabId))
  return (
    <div className="workspace">
      <Ribbon />
      {explorerOpen && <Explorer />}
      <main className="main">
        <TabBar />
        {tab ? <NotebookView key={tab.id} tab={tab} /> : <EmptyState />}
        <StatusBar />
      </main>
      <StickerLibrary />
    </div>
  )
}

function EmptyState() {
  const hint = useShortcutHint('notebook.new')
  return (
    <div className="empty-state">
      <p>Elegí una libreta en el explorador o empezá una nueva.</p>
      <button className="btn primary" onClick={() => newNotebook()}>
        Nueva libreta {hint && <kbd>{hint.slice(2, -1)}</kbd>}
      </button>
    </div>
  )
}
