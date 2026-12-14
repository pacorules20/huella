import { create } from 'zustand'
import type { TreeNode, VaultInfo, VaultPath } from '@shared/types'

export interface Tab {
  id: string
  path: VaultPath
  title: string
  /** -1 = tapa cerrada; 0 = primer spread (interior de tapa + hoja 1). */
  spread: number
}

interface VaultStore {
  info: VaultInfo | null
  tree: TreeNode | null
  expanded: Set<VaultPath>
  explorerOpen: boolean
  tabs: Tab[]
  activeTabId: string | null
  /** Texto de ubicación para la barra de estado ("Hojas 4–5 de 48"). */
  location: string
}

export const useVault = create<VaultStore>(() => ({
  info: null,
  tree: null,
  expanded: new Set(),
  explorerOpen: true,
  tabs: [],
  activeTabId: null,
  location: ''
}))

const isUnder = (path: VaultPath, base: VaultPath) => path === base || path.startsWith(base + '/')

export const vaultState = {
  reset(info: VaultInfo | null) {
    useVault.setState({ info, tree: null, expanded: new Set(), tabs: [], activeTabId: null, location: '' })
  },

  toggleExpanded(path: VaultPath, open?: boolean) {
    const expanded = new Set(useVault.getState().expanded)
    if (open ?? !expanded.has(path)) expanded.add(path)
    else expanded.delete(path)
    useVault.setState({ expanded })
  },

  openTab(path: VaultPath, title: string) {
    const { tabs } = useVault.getState()
    const existing = tabs.find((t) => t.path === path)
    if (existing) return useVault.setState({ activeTabId: existing.id })
    const tab: Tab = { id: crypto.randomUUID(), path, title, spread: -1 }
    useVault.setState({ tabs: [...tabs, tab], activeTabId: tab.id })
  },

  closeTab(id: string) {
    const { tabs, activeTabId } = useVault.getState()
    const i = tabs.findIndex((t) => t.id === id)
    if (i === -1) return
    const next = tabs.filter((t) => t.id !== id)
    const active = activeTabId === id ? (next[Math.min(i, next.length - 1)]?.id ?? null) : activeTabId
    useVault.setState({ tabs: next, activeTabId: active, location: active ? useVault.getState().location : '' })
  },

  setSpread(id: string, spread: number) {
    useVault.setState((s) => ({ tabs: s.tabs.map((t) => (t.id === id ? { ...t, spread } : t)) }))
  },

  /** Una entrada se renombró o se movió: actualizar pestañas y carpetas abiertas. */
  pathChanged(from: VaultPath, to: VaultPath, title?: string) {
    const swap = (p: VaultPath) => (isUnder(p, from) ? to + p.slice(from.length) : p)
    useVault.setState((s) => ({
      tabs: s.tabs.map((t) => (isUnder(t.path, from) ? { ...t, path: swap(t.path), title: t.path === from && title ? title : t.title } : t)),
      expanded: new Set([...s.expanded].map(swap))
    }))
  },

  pathRemoved(path: VaultPath) {
    for (const t of useVault.getState().tabs) if (isUnder(t.path, path)) vaultState.closeTab(t.id)
  }
}
