import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, writeFile, access } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { STICKER_EXTS } from '@shared/types'
import { vaultRoot } from './vault'

/**
 * Imágenes del vault, guardadas por contenido (la misma imagen dos veces es un solo archivo):
 *  - `stickers/`: la biblioteca de stickers, para reusar en cualquier libreta.
 *  - `.huella/photos/`: las fotos, pegadas una vez en una hoja (no aparecen en la biblioteca).
 */

const MAX_BYTES = 25 * 1024 * 1024

function checkExt(ext: string): string {
  const e = ext.toLowerCase().replace(/^\./, '')
  if (!(STICKER_EXTS as readonly string[]).includes(e)) throw new Error(`Formato de imagen no soportado: ${ext}`)
  return e
}

/** Un nombre de archivo de la biblioteca, sin carpetas (no se puede salir de `stickers/`). */
function checkFile(file: string): string {
  if (!file || basename(file) !== file || file.startsWith('.')) throw new Error(`Imagen no válida: ${file}`)
  checkExt(extname(file))
  return file
}

function imageStore(dir: () => string) {
  const list = async (): Promise<string[]> => {
    try {
      const entries = await readdir(dir(), { withFileTypes: true })
      return entries
        .filter((e) => e.isFile() && !e.name.startsWith('.'))
        .map((e) => e.name)
        .filter((n) => (STICKER_EXTS as readonly string[]).includes(extname(n).slice(1).toLowerCase()))
        .sort()
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw e
    }
  }

  const read = async (file: string): Promise<Uint8Array> => new Uint8Array(await readFile(join(dir(), checkFile(file))))

  const save = async (bytes: Uint8Array, ext: string): Promise<string> => {
    if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) throw new Error('La imagen está vacía')
    if (bytes.byteLength > MAX_BYTES) throw new Error('La imagen es demasiado grande (máximo 25 MB)')
    const e = checkExt(ext === 'jpeg' ? 'jpg' : ext)
    const name = `${createHash('sha256').update(bytes).digest('hex').slice(0, 20)}.${e}`
    const file = join(dir(), name)
    await mkdir(dir(), { recursive: true })
    const there = await access(file).then(
      () => true,
      () => false
    )
    if (!there) await writeFile(file, bytes)
    return name
  }

  const importFiles = async (paths: string[]): Promise<string[]> => {
    const names: string[] = []
    for (const p of paths) names.push(await save(new Uint8Array(await readFile(p)), extname(p).slice(1)))
    return names
  }

  return { list, read, save, importFiles }
}

export const stickers = imageStore(() => join(vaultRoot(), 'stickers'))
export const photos = imageStore(() => join(vaultRoot(), '.huella', 'photos'))
