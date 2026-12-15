import { access, mkdir, readdir, rename, stat } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { shell } from 'electron'
import { watch, type FSWatcher } from 'chokidar'
import {
  NOTEBOOK_EXT,
  type NewNotebookOptions,
  type Notebook,
  type Page,
  type TreeNode,
  type VaultInfo,
  type VaultPath
} from '@shared/types'
import { readJson, writeJson } from './fsutil'
import { migrateCoverImages } from './coverMigration'

const CONFIG_DIR = '.huella'

let root: string | null = null
let watcher: FSWatcher | null = null

// ── Rutas ──────────────────────────────────────────────

function requireRoot(): string {
  if (!root) throw new Error('No hay un vault abierto')
  return root
}

export const vaultRoot = requireRoot

/** Convierte una ruta del vault en absoluta, sin dejar que se escape de la carpeta. */
function abs(path: VaultPath): string {
  const r = requireRoot()
  const p = resolve(r, ...path.split('/').filter(Boolean))
  if (p !== r && !p.startsWith(r + sep)) throw new Error(`Ruta fuera del vault: ${path}`)
  return p
}

function toVaultPath(absolute: string): VaultPath {
  return relative(requireRoot(), absolute).split(sep).join('/')
}

function cleanName(name: string): string {
  const n = name.trim()
  if (!n || n.length > 120 || /[/\\:*?"<>|]/.test(n) || n.startsWith('.')) {
    throw new Error(`Nombre no válido: "${name}"`)
  }
  return n
}

function checkPageId(id: string): string {
  if (!/^[A-Za-z0-9-]{1,64}$/.test(id)) throw new Error(`Id de hoja no válido: ${id}`)
  return id
}

async function exists(p: string): Promise<boolean> {
  return access(p).then(
    () => true,
    () => false
  )
}

async function ensureFree(p: string): Promise<void> {
  if (await exists(p)) throw new Error(`Ya existe "${basename(p)}"`)
}

const isNotebookDir = (name: string) => name.endsWith(NOTEBOOK_EXT)

/** `stickers/` en la raíz es la biblioteca de stickers: no se muestra ni se puede pisar. */
const STICKERS_DIR = 'stickers'
const isStickersDir = (full: string) => dirname(full) === requireRoot() && basename(full).toLowerCase() === STICKERS_DIR

function checkNotReserved(full: string): void {
  if (isStickersDir(full)) throw new Error('El nombre "stickers" está reservado para la biblioteca de stickers')
}

// ── Vault ──────────────────────────────────────────────

export async function openVault(dir: string, onTreeChanged: () => void): Promise<VaultInfo> {
  const r = resolve(dir)
  if (!(await stat(r)).isDirectory()) throw new Error('El vault tiene que ser una carpeta')
  await closeVault()
  root = r

  const cfg = join(r, CONFIG_DIR, 'vault.json')
  if (!(await readJson(cfg))) await writeJson(cfg, { version: 1, createdAt: new Date().toISOString() })
  // Antes de leer el árbol: así el explorador ya muestra las tapas con su imagen nueva.
  await migrateCoverImages(r).catch((e) => console.error('No se pudieron migrar las tapas:', e))

  let timer: NodeJS.Timeout | undefined
  watcher = watch(r, {
    ignoreInitial: true,
    depth: 32,
    // Solo interesan carpetas y libretas: lo de adentro de una libreta lo maneja la app.
    ignored: (p: string) => {
      const rel = relative(r, p)
      if (!rel) return false
      const parts = rel.split(sep)
      return parts.some((x) => x.startsWith('.')) || parts.slice(0, -1).some(isNotebookDir)
    }
  })
  const changed = () => {
    clearTimeout(timer)
    timer = setTimeout(onTreeChanged, 150)
  }
  watcher.on('addDir', changed).on('unlinkDir', changed)

  return { root: r, name: basename(r) }
}

export async function closeVault(): Promise<void> {
  await watcher?.close()
  watcher = null
  root = null
}

export async function readTree(): Promise<TreeNode> {
  const walk = async (dir: string): Promise<TreeNode[]> => {
    const entries = await readdir(dir, { withFileTypes: true })
    const nodes = await Promise.all(
      entries
        .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !isStickersDir(join(dir, e.name)))
        .map(async (e): Promise<TreeNode> => {
          const full = join(dir, e.name)
          if (isNotebookDir(e.name)) {
            const nb = await readJson<Notebook>(join(full, 'notebook.json'))
            return {
              kind: 'notebook',
              name: e.name.slice(0, -NOTEBOOK_EXT.length),
              path: toVaultPath(full),
              coverColor: nb?.cover.color ?? '#555',
              coverImage: nb?.cover.image,
              pageCount: nb?.pages.length ?? 0
            }
          }
          return { kind: 'folder', name: e.name, path: toVaultPath(full), children: await walk(full) }
        })
    )
    // Carpetas primero, después libretas; alfabético dentro de cada grupo.
    return nodes.sort(
      (a, b) => (a.kind === b.kind ? 0 : a.kind === 'folder' ? -1 : 1) || a.name.localeCompare(b.name, 'es')
    )
  }
  const r = requireRoot()
  return { kind: 'folder', name: basename(r), path: '', children: await walk(r) }
}

// ── Entradas del explorador ────────────────────────────

export async function createFolder(parent: VaultPath, name: string): Promise<VaultPath> {
  const p = join(abs(parent), cleanName(name))
  checkNotReserved(p)
  await ensureFree(p)
  await mkdir(p)
  return toVaultPath(p)
}

export async function createNotebook(parent: VaultPath, opts: NewNotebookOptions): Promise<VaultPath> {
  const title = cleanName(opts.title)
  const p = join(abs(parent), title + NOTEBOOK_EXT)
  await ensureFree(p)
  const now = new Date().toISOString()
  const notebook: Notebook = {
    version: 1,
    id: crypto.randomUUID(),
    title,
    cover: {
      color: opts.coverColor,
      ...(typeof opts.coverImage === 'string' && basename(opts.coverImage) === opts.coverImage && !opts.coverImage.startsWith('.')
        ? { image: opts.coverImage }
        : {})
    },
    defaultTemplate: opts.template,
    paperColor: opts.paperColor,
    // Las hojas vacías no tienen archivo: se crea recién cuando se escribe en ellas.
    pages: Array.from({ length: Math.max(1, Math.min(opts.pageCount, 400)) }, () => crypto.randomUUID()),
    createdAt: now,
    updatedAt: now
  }
  await mkdir(join(p, 'pages'), { recursive: true })
  await writeJson(join(p, 'notebook.json'), notebook)
  return toVaultPath(p)
}

export async function renameEntry(path: VaultPath, newName: string): Promise<VaultPath> {
  if (!path) throw new Error('No se puede renombrar la raíz del vault')
  const from = abs(path)
  const notebook = isNotebookDir(basename(from))
  const name = cleanName(newName)
  const to = join(from, '..', notebook ? name + NOTEBOOK_EXT : name)
  if (to === from) return path
  checkNotReserved(to)
  await ensureFree(to)
  await rename(from, to)
  if (notebook) {
    const file = join(to, 'notebook.json')
    const nb = await readJson<Notebook>(file)
    if (nb) await writeJson(file, { ...nb, title: name, updatedAt: new Date().toISOString() })
  }
  return toVaultPath(to)
}

export async function moveEntry(path: VaultPath, newParent: VaultPath): Promise<VaultPath> {
  if (!path) throw new Error('No se puede mover la raíz del vault')
  const from = abs(path)
  const parent = abs(newParent)
  if (parent === from || parent.startsWith(from + sep)) throw new Error('No se puede mover una carpeta dentro de sí misma')
  if (isNotebookDir(basename(parent))) throw new Error('Solo se puede mover a una carpeta')
  const to = join(parent, basename(from))
  if (to === from) return path
  checkNotReserved(to)
  await ensureFree(to)
  await rename(from, to)
  return toVaultPath(to)
}

export async function trashEntry(path: VaultPath): Promise<void> {
  if (!path) throw new Error('No se puede borrar la raíz del vault')
  await shell.trashItem(abs(path))
}

// ── Libretas y hojas ───────────────────────────────────

function notebookDir(path: VaultPath): string {
  const p = abs(path)
  if (!isNotebookDir(basename(p))) throw new Error(`No es una libreta: ${path}`)
  return p
}

export async function loadNotebook(path: VaultPath): Promise<Notebook> {
  const nb = await readJson<Notebook>(join(notebookDir(path), 'notebook.json'))
  if (!nb) throw new Error(`La libreta no tiene notebook.json: ${path}`)
  return nb
}

export async function saveNotebook(path: VaultPath, notebook: Notebook): Promise<void> {
  await writeJson(join(notebookDir(path), 'notebook.json'), { ...notebook, updatedAt: new Date().toISOString() })
}

const pageFile = (path: VaultPath, id: string) => join(notebookDir(path), 'pages', `${checkPageId(id)}.json`)

export function loadPage(path: VaultPath, id: string): Promise<Page | null> {
  return readJson<Page>(pageFile(path, id))
}

export function savePage(path: VaultPath, page: Page): Promise<void> {
  return writeJson(pageFile(path, page.id), page)
}

export async function deletePage(path: VaultPath, id: string): Promise<void> {
  const f = pageFile(path, id)
  if (await exists(f)) await shell.trashItem(f)
}
