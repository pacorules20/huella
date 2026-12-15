import type { Sticker } from '@shared/types'
import { useEffect, useState } from 'react'
import { api } from '../../api'

/**
 * Imágenes de stickers y fotos ya decodificadas, por clave (ver `imageKey`).
 * El dibujo es sincrónico: si una imagen todavía no está, se pide y al llegar se avisa.
 */

/** Clave de una imagen: el nombre de archivo de un sticker, o `photo:` + el de una foto. */
export const imageKey = (s: Pick<Sticker, 'file' | 'kind'>) => (s.kind === 'photo' ? `photo:${s.file}` : s.file)

/** Los bytes de una imagen, de la biblioteca de stickers o de las fotos según su clave. */
export const readImage = (key: string) =>
  key.startsWith('photo:') ? api.photos.read(key.slice(6)) : api.stickers.read(key)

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
    p = readImage(file)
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
  const bytes = await readImage(file)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return `data:${mimeOf(file)};base64,${btoa(bin)}`
}

const urls = new Map<string, Promise<string>>()

/** URL de la imagen para usar en el DOM (tapa): se arma una vez por archivo. */
export function stickerUrl(file: string): Promise<string> {
  let p = urls.get(file)
  if (!p) {
    p = readImage(file)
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

/**
 * Borde blanco de una foto, en px de la imagen: como una foto impresa. El recuadro de la
 * foto (lo que se guarda como `w` × `h`) incluye el borde.
 */
export function photoBorder(img: { width: number; height: number }): number {
  return Math.max(1, Math.round(Math.max(img.width, img.height) * 0.035))
}

/** Tamaño de la foto con su borde, en px de la imagen. */
export function photoSize(img: { width: number; height: number }): { width: number; height: number } {
  const b = photoBorder(img)
  return { width: img.width + 2 * b, height: img.height + 2 * b }
}

/**
 * Dibuja una foto con su borde dentro del recuadro `w` × `h` centrado en el origen
 * (en las unidades que tenga el contexto).
 */
export function drawPhoto(ctx: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }, w: number, h: number): void {
  const b = photoBorder(img)
  const full = photoSize(img)
  const bx = (w * b) / full.width
  const by = (h * b) / full.height
  ctx.fillStyle = '#fdfdfb'
  ctx.fillRect(-w / 2, -h / 2, w, h)
  ctx.drawImage(img, -w / 2 + bx, -h / 2 + by, w - 2 * bx, h - 2 * by)
  // Un filo apenas visible: sobre papel blanco, el borde no se pierde.
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.14)'
  ctx.lineWidth = Math.min(w, h) * 0.004
  ctx.strokeRect(-w / 2, -h / 2, w, h)
}
