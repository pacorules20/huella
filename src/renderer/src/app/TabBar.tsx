import { X } from 'lucide-react'
import type { TreeNode } from '@shared/types'
import { useVault, vaultState } from '../store/vault'
import { MiniCover } from '../features/explorer/Explorer'

type Covers = Map<string, { color: string; image?: string }>

/** Tapa de cada libreta del vault (color e imagen), por ruta. */
function covers(node: TreeNode | null, out: Covers = new Map()): Covers {
  if (!node) return out
  if (node.kind === 'notebook') out.set(node.path, { color: node.coverColor, image: node.coverImage })
  else node.children.forEach((c) => covers(c, out))
  return out
}

export function TabBar() {
  const tabs = useVault((s) => s.tabs)
  const activeTabId = useVault((s) => s.activeTabId)
  const all = covers(useVault((s) => s.tree))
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
          <MiniCover color={all.get(t.path)?.color ?? 'var(--text-faint)'} image={all.get(t.path)?.image} small />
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
