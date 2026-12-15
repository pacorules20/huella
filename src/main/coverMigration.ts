import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { shell } from 'electron'
import { COVER_PAGE_IDS, NOTEBOOK_EXT, type Notebook, type Page } from '@shared/types'
import { readJson, writeJson } from './fsutil'
import { photos, stickers } from './stickers'

/**
 * Antes, la imagen de tapa se guardaba en la biblioteca (`stickers/`) y aparecía ahí como
 * un sticker más. Ahora va con las fotos (`.huella/photos/`, clave `photo:<archivo>`).
 * Al abrir el vault, las tapas viejas se pasan a fotos; si la imagen no se usa como sticker
 * en ninguna hoja ni tapa, sale de la biblioteca (a la papelera, no se borra).
 */
export async function migrateCoverImages(root: string): Promise<void> {
  const notebooks: string[] = []
  const walk = async (dir: string, top: boolean) => {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      if (!e.isDirectory() || e.name.startsWith('.') || (top && e.name === 'stickers')) continue
      const full = join(dir, e.name)
      if (e.name.endsWith(NOTEBOOK_EXT)) notebooks.push(full)
      else await walk(full, false)
    }
  }
  await walk(root, true)

  const moved = new Set<string>()
  /** Archivos de la biblioteca que sí se usan como sticker (en hojas o tapas). */
  const used = new Set<string>()
  for (const dir of notebooks) {
    const file = join(dir, 'notebook.json')
    const nb = await readJson<Notebook>(file)
    if (!nb) continue
    for (const s of nb.cover.stickers ?? []) if (s.kind !== 'photo') used.add(s.file)
    for (const id of [...nb.pages, ...COVER_PAGE_IDS]) {
      const page = await readJson<Page>(join(dir, 'pages', `${id}.json`)).catch(() => null)
      for (const s of page?.stickers ?? []) if (s.kind !== 'photo') used.add(s.file)
    }
    const image = nb.cover.image
    if (!image || image.startsWith('photo:')) continue
    try {
      const bytes = await stickers.read(image)
      const name = await photos.save(bytes, image.split('.').pop() ?? '')
      await writeJson(file, { ...nb, cover: { ...nb.cover, image: `photo:${name}` } })
      moved.add(image)
    } catch {
      // La imagen ya no está o no se puede leer: la tapa queda como estaba.
    }
  }

  for (const image of moved) {
    if (used.has(image)) continue
    await shell.trashItem(join(root, 'stickers', image)).catch(() => {})
  }
}
