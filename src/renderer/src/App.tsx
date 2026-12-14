import { useEffect, useState } from 'react'
import { api } from './api'
import { Ribbon } from './app/Ribbon'
import { StatusBar } from './app/StatusBar'
import { TabBar } from './app/TabBar'
import { Welcome } from './app/Welcome'
import { Explorer } from './features/explorer/Explorer'
import { NotebookView } from './features/notebook/NotebookView'
import { flushSaves, hasPendingSaves } from './features/notebook/saver'
import { newNotebook, openVault, refreshTree } from './store/actions'
import { useDialog } from './store/ui'
import { useVault, vaultState } from './store/vault'
import { Overlays } from './ui/Overlays'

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || useDialog.getState().dialog || !useVault.getState().info) return
      const k = e.key.toLowerCase()
      if (k === 'n') {
        e.preventDefault()
        void newNotebook()
      } else if (k === 'b') {
        e.preventDefault()
        useVault.setState((s) => ({ explorerOpen: !s.explorerOpen }))
      } else if (k === 'w') {
        e.preventDefault()
        const id = useVault.getState().activeTabId
        if (id) vaultState.closeTab(id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (booting) return <div className="app" />

  return (
    <div className="app">
      {info ? <Workspace /> : <Welcome />}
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
    </div>
  )
}

function EmptyState() {
  return (
    <div className="empty-state">
      <p>Abrí una libreta desde el explorador</p>
      <button className="btn" onClick={() => newNotebook()}>
        Nueva libreta <kbd>Ctrl+N</kbd>
      </button>
    </div>
  )
}
