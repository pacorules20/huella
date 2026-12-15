import { NOTEBOOK_EXT, type TreeNode, type VaultPath } from '@shared/types'
import { api, errorMessage } from '../api'
import { flushSaves } from '../features/notebook/saver'
import { askConfirm, askNewNotebook, askText, notify } from './ui'
import { useVault, vaultState } from './vault'
import { loadTemplates, useTemplates } from './templates'

/** Corre una acción y muestra cualquier error como aviso, en vez de romper la UI. */
async function guard<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn()
  } catch (e) {
    notify(errorMessage(e), 'error')
    return undefined
  }
}

const parentOf = (path: VaultPath) => path.split('/').slice(0, -1).join('/')

export const refreshTree = () =>
  guard(async () => {
    if (useVault.getState().info) useVault.setState({ tree: await api.vault.tree() })
  })

export const openVault = (root: string) =>
  guard(async () => {
    await flushSaves()
    vaultState.reset(await api.vault.open(root))
    await Promise.all([refreshTree(), loadTemplates()])
  })

export const pickVault = () =>
  guard(async () => {
    const root = await api.vault.pick()
    if (root) await openVault(root)
  })

export const closeVault = () =>
  guard(async () => {
    await flushSaves()
    await api.vault.close()
    vaultState.reset(null)
    useTemplates.setState({ list: [] })
  })

export const newNotebook = (parent: VaultPath = '') =>
  guard(async () => {
    const opts = await askNewNotebook(parent)
    if (!opts) return
    const path = await api.entries.createNotebook(parent, opts)
    if (parent) vaultState.toggleExpanded(parent, true)
    await refreshTree()
    vaultState.openTab(path, opts.title)
  })

export const newFolder = (parent: VaultPath = '') =>
  guard(async () => {
    const name = await askText('Nueva carpeta', '', 'Crear')
    if (!name) return
    await api.entries.createFolder(parent, name)
    if (parent) vaultState.toggleExpanded(parent, true)
    await refreshTree()
  })

export const renameEntry = (node: TreeNode) =>
  guard(async () => {
    const name = await askText(node.kind === 'notebook' ? 'Renombrar libreta' : 'Renombrar carpeta', node.name, 'Renombrar')
    if (!name || name === node.name) return
    await flushSaves()
    const to = await api.entries.rename(node.path, name)
    vaultState.pathChanged(node.path, to, name)
    await refreshTree()
  })

export const moveEntry = (path: VaultPath, newParent: VaultPath) =>
  guard(async () => {
    if (parentOf(path) === newParent) return
    await flushSaves()
    const to = await api.entries.move(path, newParent)
    vaultState.pathChanged(path, to)
    if (newParent) vaultState.toggleExpanded(newParent, true)
    await refreshTree()
  })

export const trashEntry = (node: TreeNode) =>
  guard(async () => {
    const what = node.kind === 'notebook' ? `la libreta "${node.name}"` : `la carpeta "${node.name}" y todo su contenido`
    const ok = await askConfirm('Mover a la papelera', `Se va a mover ${what} a la papelera del sistema.`, 'Mover a la papelera', true)
    if (!ok) return
    await flushSaves()
    await api.entries.trash(node.path)
    vaultState.pathRemoved(node.path)
    await refreshTree()
  })

export const notebookName = (path: VaultPath) => (path.split('/').pop() ?? '').replace(NOTEBOOK_EXT, '')
