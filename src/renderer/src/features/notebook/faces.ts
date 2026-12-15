import type { Page } from '@shared/types'
import { preloadStickers, renderPage } from '../ink/render'
import { useThumbRevs } from '../pages/thumbs'

/**
 * Caras de hoja para la animación: cada hoja dibujada entera (papel, plantilla,
 * stickers y tinta) con el mismo código que la vista, así al terminar el giro
 * no cambia nada. Se dibujan de antemano, en ratos libres, para las hojas vecinas.
 */

interface Entry {
  rev: number
  res: number
  canvas: HTMLCanvasElement
}

const cache = new Map<string, Entry>()
/** Límite de caras guardadas (cada una pesa unos pocos MB). */
const MAX = 12

const revOf = (id: string) => useThumbRevs.getState().revs[id] ?? 0

/** Resolución de las caras (px por mm): la de la pantalla, con un tope para no pesar de más. */
export function faceRes(screenPxPerMm: number): number {
  return Math.min(6, Math.max(2, Math.round(screenPxPerMm * 2) / 2))
}

function fresh(page: Page, res: number): Entry | null {
  const e = cache.get(page.id)
  return e && e.rev === revOf(page.id) && e.res === res ? e : null
}

/** La cara de una hoja, dibujada ahora si no estaba lista. */
export function faceCanvas(page: Page, res: number): HTMLCanvasElement {
  const ready = fresh(page, res)
  if (ready) {
    // Recién usada: pasa al final (la más vieja es la que se descarta).
    cache.delete(page.id)
    cache.set(page.id, ready)
    return ready.canvas
  }
  const canvas = renderPage(page, res)
  cache.set(page.id, { rev: revOf(page.id), res, canvas })
  while (cache.size > MAX) cache.delete(cache.keys().next().value!)
  return canvas
}

let queue: { page: Page; res: number }[] = []
let idle = 0
let generation = 0

/**
 * Dibuja de antemano las caras que falten: una hoja por rato libre, para no trabar
 * nunca un cuadro. Primero se cargan los stickers, así la cara sale completa.
 */
export function prewarmFaces(pages: readonly Page[], res: number): void {
  const gen = ++generation
  void preloadStickers(pages).then(() => {
    if (gen !== generation) return
    queue = pages.filter((p) => !fresh(p, res)).map((page) => ({ page, res }))
    if (idle || queue.length === 0) return
    const work = (deadline: IdleDeadline) => {
      idle = 0
      // Al menos una hoja por vez; más si sobra tiempo libre.
      do {
        const next = queue.shift()
        if (next && !fresh(next.page, next.res)) faceCanvas(next.page, next.res)
      } while (queue.length && deadline.timeRemaining() > 12)
      if (queue.length) idle = requestIdleCallback(work, { timeout: 3000 })
    }
    idle = requestIdleCallback(work, { timeout: 3000 })
  })
}
