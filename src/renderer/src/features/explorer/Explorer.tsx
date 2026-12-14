import { useState, type DragEvent } from 'react'
import { BookOpen, BookPlus, ChevronRight, Folder, FolderPlus, Pencil, Trash2 } from 'lucide-react'
import type { TreeNode, VaultPath } from '@shared/types'
import { moveEntry, newFolder, newNotebook, renameEntry, trashEntry } from '../../store/actions'
import { openMenu, type MenuItem } from '../../store/ui'
import { useVault, vaultState } from '../../store/vault'

const DRAG_TYPE = 'application/x-huella-path'

/** Árbol del vault: carpetas y libretas, con menú contextual y arrastrar para mover. */
export function Explorer() {
  const tree = useVault((s) => s.tree)
  const name = useVault((s) => s.info?.name)
  const [dropTarget, setDropTarget] = useState<VaultPath | null>(null)

  const rootMenu: MenuItem[] = [
    { label: 'Nueva libreta', icon: <BookPlus size={14} />, onClick: () => newNotebook('') },
    { label: 'Nueva carpeta', icon: <FolderPlus size={14} />, onClick: () => newFolder('') }
  ]

  return (
    <aside className="explorer">
      <div className="explorer-header">
        <span className="explorer-title" title={name}>
          {name}
        </span>
        <button className="icon-btn" title="Nueva libreta" onClick={() => newNotebook('')}>
          <BookPlus size={15} />
        </button>
        <button className="icon-btn" title="Nueva carpeta" onClick={() => newFolder('')}>
          <FolderPlus size={15} />
        </button>
      </div>
      <div
        className={`explorer-tree ${dropTarget === '' ? 'drop' : ''}`}
        onContextMenu={(e) => e.target === e.currentTarget && openMenu(e, rootMenu)}
        {...dropHandlers('', setDropTarget)}
      >
        {tree?.kind === 'folder' && tree.children.length === 0 && (
          <div className="explorer-empty">
            Todavía no hay libretas.
            <button className="btn primary" onClick={() => newNotebook('')}>
              Crear la primera
            </button>
          </div>
        )}
        {tree?.kind === 'folder' &&
          tree.children.map((n) => <Row key={n.path} node={n} depth={0} dropTarget={dropTarget} setDropTarget={setDropTarget} />)}
      </div>
    </aside>
  )
}

interface RowProps {
  node: TreeNode
  depth: number
  dropTarget: VaultPath | null
  setDropTarget: (p: VaultPath | null) => void
}

function Row({ node, depth, dropTarget, setDropTarget }: RowProps) {
  const expanded = useVault((s) => s.expanded.has(node.path))
  const active = useVault((s) => s.tabs.find((t) => t.id === s.activeTabId)?.path === node.path)

  const onDragStart = (e: DragEvent) => {
    e.dataTransfer.setData(DRAG_TYPE, node.path)
    e.dataTransfer.effectAllowed = 'move'
  }

  const common: MenuItem[] = [
    { label: 'Renombrar', icon: <Pencil size={14} />, onClick: () => renameEntry(node) },
    'separator',
    { label: 'Mover a la papelera', icon: <Trash2 size={14} />, danger: true, onClick: () => trashEntry(node) }
  ]

  if (node.kind === 'notebook') {
    return (
      <div
        className={`tree-row ${active ? 'active' : ''}`}
        style={{ paddingLeft: 10 + depth * 14 }}
        draggable
        onDragStart={onDragStart}
        onClick={() => vaultState.openTab(node.path, node.name)}
        onContextMenu={(e) =>
          openMenu(e, [{ label: 'Abrir', icon: <BookOpen size={14} />, onClick: () => vaultState.openTab(node.path, node.name) }, ...common])
        }
      >
        <span className="tree-chevron" />
        <span className="tree-book" style={{ background: node.coverColor }} />
        <span className="tree-name">{node.name}</span>
      </div>
    )
  }

  return (
    <>
      <div
        className={`tree-row folder ${dropTarget === node.path ? 'drop' : ''}`}
        style={{ paddingLeft: 10 + depth * 14 }}
        draggable
        onDragStart={onDragStart}
        onClick={() => vaultState.toggleExpanded(node.path)}
        onContextMenu={(e) =>
          openMenu(e, [
            { label: 'Nueva libreta aquí', icon: <BookPlus size={14} />, onClick: () => newNotebook(node.path) },
            { label: 'Nueva carpeta aquí', icon: <FolderPlus size={14} />, onClick: () => newFolder(node.path) },
            'separator',
            ...common
          ])
        }
        {...dropHandlers(node.path, setDropTarget)}
      >
        <span className={`tree-chevron ${expanded ? 'open' : ''}`}>
          <ChevronRight size={13} />
        </span>
        <Folder size={14} className="tree-folder-icon" />
        <span className="tree-name">{node.name}</span>
      </div>
      {expanded &&
        node.children.map((c) => (
          <Row key={c.path} node={c} depth={depth + 1} dropTarget={dropTarget} setDropTarget={setDropTarget} />
        ))}
    </>
  )
}

function dropHandlers(target: VaultPath, setDropTarget: (p: VaultPath | null) => void) {
  return {
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(DRAG_TYPE)) return
      e.preventDefault()
      e.stopPropagation()
      e.dataTransfer.dropEffect = 'move'
      setDropTarget(target)
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropTarget(null)
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      setDropTarget(null)
      const path = e.dataTransfer.getData(DRAG_TYPE)
      if (path) moveEntry(path, target)
    }
  }
}
