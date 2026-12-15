import { useEffect, useState } from 'react'
import { api } from '../../api'

/**
 * Imágenes de stickers ya decodificadas, por nombre de archivo de la biblioteca.
 * El dibujo es sincrónico: si una imagen todavía no está, se pide y al llegar se avisa.
 */

const bitmaps = new Map<string, ImageBitmap>()
const pending = new Map<string, Promise<ImageBitmap>>()
const failed = new Set<string>()
const listeners = new Set<() => void>()

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' }
export const mimeOf = (file: string) => MIME[file.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream'

export function loadSticker(file: string): Promise<ImageBitmap> {
  const ready = bitmaps.get(file)
  if (ready) return Promise.resolve(ready)
  let p = pending.get(file)
  if (!p) {
    p = api.stickers
      .read(file)
      .then((bytes) => createImageBitmap(new Blob([bytes as BlobPart], { type: mimeOf(file) })))
      .then((bmp) => {
        bitmaps.set(file, bmp)
        pending.delete(file)
        for (const l of listeners) l()
        return bmp
      })
      .catch((e) => {
        pending.delete(file)
        failed.add(file)
        throw e
      })
    pending.set(file, p)
  }
  return p
}

/** La imagen si ya está; si no, la pide y devuelve `null` (se avisa con `onStickerLoaded`). */
export function stickerImage(file: string): ImageBitmap | null {
  const bmp = bitmaps.get(file)
  if (bmp) return bmp
  if (!failed.has(file)) loadSticker(file).catch(() => {})
  return null
}

export function onStickerLoaded(cb: () => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export async function stickerDataUrl(file: string): Promise<string> {
  const bytes = await api.stickers.read(file)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return `data:${mimeOf(file)};base64,${btoa(bin)}`
}

const urls = new Map<string, Promise<string>>()

/** URL de la imagen para usar en el DOM (tapa): se arma una vez por archivo. */
export function stickerUrl(file: string): Promise<string> {
  let p = urls.get(file)
  if (!p) {
    p = api.stickers
      .read(file)
      .then((bytes) => URL.createObjectURL(new Blob([bytes as BlobPart], { type: mimeOf(file) })))
    p.catch(() => urls.delete(file))
    urls.set(file, p)
  }
  return p
}

/** La URL de una imagen de la biblioteca, o `null` mientras se lee. */
export function useStickerUrl(file: string | undefined): string | null {
  const [url, setUrl] = useState<{ file: string; url: string } | null>(null)
  useEffect(() => {
    if (!file) return
    let alive = true
    stickerUrl(file)
      .then((u) => alive && setUrl({ file, url: u }))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [file])
  return file && url?.file === file ? url.url : null
}
