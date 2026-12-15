import { X } from 'lucide-react'
import type { TreeNode } from '@shared/types'
import { useVault, vaultState } from '../store/vault'

/** Color de tapa de cada libreta del vault, por ruta. */
function coverColors(node: TreeNode | null, out = new Map<string, string>()): Map<string, string> {
  if (!node) return out
  if (node.kind === 'notebook') out.set(node.path, node.coverColor)
  else node.children.forEach((c) => coverColors(c, out))
  return out
}

export function TabBar() {
  const tabs = useVault((s) => s.tabs)
  const activeTabId = useVault((s) => s.activeTabId)
  const colors = coverColors(useVault((s) => s.tree))
  return (
    <div className="tabbar">
      {tabs.map((t) => (
        <div
          key={t.id}
          className={`tab ${t.id === activeTabId ? 'active' : ''}`}
          onClick={() => useVault.setState({ activeTabId: t.id })}
          onAuxClick={(e) => e.button === 1 && vaultState.closeTab(t.id)}
          title={t.path}
        >
          <span className="tree-book" style={{ background: colors.get(t.path) ?? 'var(--text-faint)' }} />
          <span className="tab-title">{t.title}</span>
          <button
            className="tab-close"
            title="Cerrar (Ctrl+W)"
            onClick={(e) => {
              e.stopPropagation()
              vaultState.closeTab(t.id)
            }}
          >
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  )
}
