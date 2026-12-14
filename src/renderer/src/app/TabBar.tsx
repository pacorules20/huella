import { X } from 'lucide-react'
import { useVault, vaultState } from '../store/vault'

export function TabBar() {
  const tabs = useVault((s) => s.tabs)
  const activeTabId = useVault((s) => s.activeTabId)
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
