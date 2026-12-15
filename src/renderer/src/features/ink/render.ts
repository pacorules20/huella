import { A4, type Page, type Sticker, type Stroke, type Tool } from '@shared/types'
import { drawTemplate, type MmRect } from '../templates/drawTemplate'
import { drawPhoto, imageKey, loadSticker, stickerImage } from '../stickers/images'
import { addDiscs, strokeDiscs } from './geometry'
import { pencilFill } from './texture'
import { fillText, textBox } from './text'

/** Dibujo de una hoja, compartido por el motor, las miniaturas y la exportación. */

/** Cómo se compone cada herramienta sobre la tinta existente. */
export const LOOKS: Record<Tool, { alpha: number; composite: GlobalCompositeOperation }> = {
  pen: { alpha: 1, composite: 'source-over' },
  pencil: { alpha: 0.82, composite: 'source-over' },
  // Fibrón: punta ancha y pareja, tinta casi opaca (apenas deja ver la trama del papel).
  marker: { alpha: 0.94, composite: 'source-over' },
  // multiply: el resaltador queda "por debajo" de la tinta, como en papel.
  highlighter: { alpha: 0.45, composite: 'multiply' },
  eraser: { alpha: 1, composite: 'destination-out' },
  text: { alpha: 1, composite: 'source-over' }
}

/** Geometría de cada trazo, calculada una sola vez (lo caro es armar los discos, no rellenar). */
const geometries = new WeakMap<Stroke, { path: Path2D; box: MmRect }>()

export function strokeGeometry(stroke: Stroke): { path: Path2D; box: MmRect } {
  let g = geometries.get(stroke)
  if (!g && stroke.tool === 'text') {
    // El texto no es un contorno: se dibuja con `fillText`; acá solo importa su caja.
    g = { path: new Path2D(), box: textBox(stroke) }
    geometries.set(stroke, g)
  }
  if (!g) {
    const discs = strokeDiscs(stroke, stroke.points)
    const path = new Path2D()
    addDiscs(path, discs, null)
    const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
    for (const d of discs) {
      box.x0 = Math.min(box.x0, d.x - d.r)
      box.y0 = Math.min(box.y0, d.y - d.r)
      box.x1 = Math.max(box.x1, d.x + d.r)
      box.y1 = Math.max(box.y1, d.y + d.r)
    }
    g = { path, box }
    geometries.set(stroke, g)
  }
  return g
}

/** Todos los trazos de una hoja, en orden; con `vis`, solo los que caen en ese rectángulo. */
export function drawStrokes(ctx: CanvasRenderingContext2D, strokes: readonly Stroke[], vis: MmRect | null): void {
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, A4.w, A4.h)
  ctx.clip()
  for (const stroke of strokes) {
    const { path, box } = strokeGeometry(stroke)
    if (vis && (box.x1 < vis.x0 || box.x0 > vis.x1 || box.y1 < vis.y0 || box.y0 > vis.y1)) continue
    const look = LOOKS[stroke.tool]
    ctx.globalCompositeOperation = look.composite
    ctx.globalAlpha = look.alpha
    ctx.fillStyle = inkFill(ctx, stroke)
    if (stroke.tool === 'text') fillText(ctx, stroke)
    else ctx.fill(path)
  }
  ctx.restore()
}

/** Con qué se rellena un trazo (el contexto ya viene en mm de la hoja): el lápiz deja grano. */
export function inkFill(ctx: CanvasRenderingContext2D, stroke: Stroke): string | CanvasPattern {
  if (stroke.tool === 'eraser') return '#000'
  return stroke.tool === 'pencil' ? pencilFill(ctx, stroke.color) : stroke.color
}

/** Un sticker (el contexto ya viene en mm de la hoja). Si su imagen no cargó todavía, se saltea. */
function drawSticker(ctx: CanvasRenderingContext2D, s: Sticker): void {
  const img = stickerImage(imageKey(s))
  if (!img) return
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, A4.w, A4.h)
  ctx.clip()
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.translate(s.x, s.y)
  ctx.rotate(s.rotation)
  if (s.kind === 'photo') drawPhoto(ctx, img, s.w, s.h)
  else ctx.drawImage(img, -s.w / 2, -s.h / 2, s.w, s.h)
  ctx.restore()
}

/**
 * Tinta y stickers de una hoja, apilados en el orden en que se agregaron: un sticker tapa
 * lo escrito antes y queda debajo de lo escrito después. `segments[i]` es la tinta entre
 * el sticker `i - 1` y el `i`; hay siempre un tramo más que stickers.
 */
export interface PageLayers {
  segments: Stroke[][]
  stickers: Sticker[]
}

export function pageLayers(page: Page): PageLayers {
  const stickers = [...(page.stickers ?? [])].sort((a, b) => a.createdAt - b.createdAt)
  const segments: Stroke[][] = [[]]
  let k = 0
  for (const stroke of page.strokes) {
    while (k < stickers.length && stickers[k].createdAt < stroke.createdAt) {
      segments.push([])
      k++
    }
    segments[segments.length - 1].push(stroke)
  }
  while (segments.length <= stickers.length) segments.push([])
  return { segments, stickers }
}

/**
 * Lo que se dibuja de cada tramo de tinta: sus trazos y, al final, las gomas de los tramos
 * de arriba. La goma borra tinta aunque haya quedado debajo de un sticker, pero nunca el sticker.
 */
export function segmentStrokes(layers: PageLayers, i: number): Stroke[] {
  const later = layers.segments.slice(i + 1).flatMap((seg) => seg.filter((s) => s.tool === 'eraser'))
  return later.length ? [...layers.segments[i], ...later] : layers.segments[i]
}

/** Canvas de trabajo reutilizables, uno por tamaño (los que se usan son pocos: vista, copias, miniaturas). */
const scratches = new Map<string, CanvasRenderingContext2D>()

function scratchLike(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const key = `${canvas.width}x${canvas.height}`
  let ctx = scratches.get(key)
  if (!ctx) {
    const c = document.createElement('canvas')
    c.width = canvas.width
    c.height = canvas.height
    ctx = c.getContext('2d')!
    scratches.set(key, ctx)
    while (scratches.size > 4) scratches.delete(scratches.keys().next().value!)
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  return ctx
}

/** Borra con un trazo de goma ya armado (el de la goma en curso, que todavía no es un trazo guardado). */
function eraseWith(ctx: CanvasRenderingContext2D, path: Path2D): void {
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, A4.w, A4.h)
  ctx.clip()
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'destination-out'
  ctx.fillStyle = '#000'
  ctx.fill(path)
  ctx.restore()
}

/**
 * Tinta y stickers de una hoja sobre una capa transparente (el contexto ya viene en mm de
 * la hoja y no tiene nada de esta hoja debajo). Con `vis`, solo los trazos de ese rectángulo.
 * `liveEraser`: la goma que se está pasando ahora, que también borra.
 *
 * Sin stickers es un solo dibujo. Con stickers, cada tramo de tinta va en su propia capa
 * (así la goma no los borra) y los stickers quedan entre medio.
 */
export function drawContent(
  ctx: CanvasRenderingContext2D,
  page: Page,
  vis: MmRect | null,
  liveEraser?: Path2D | null
): void {
  if (!page.stickers?.length) {
    drawStrokes(ctx, page.strokes, vis)
    if (liveEraser) eraseWith(ctx, liveEraser)
    return
  }
  const layers = pageLayers(page)
  const t = ctx.getTransform()
  layers.segments.forEach((_, i) => {
    const strokes = segmentStrokes(layers, i)
    if (strokes.some((s) => s.tool !== 'eraser')) {
      // El primer tramo va directo: debajo no hay nada que la goma pueda borrar por error.
      const target = i === 0 ? ctx : scratchLike(ctx.canvas as HTMLCanvasElement)
      if (target !== ctx) target.setTransform(t)
      drawStrokes(target, strokes, vis)
      if (liveEraser) eraseWith(target, liveEraser)
      if (target !== ctx) {
        ctx.save()
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
        ctx.drawImage(target.canvas, 0, 0)
        ctx.restore()
      }
    }
    if (i < layers.stickers.length) drawSticker(ctx, layers.stickers[i])
  })
}

/** Espera a que estén cargadas las imágenes de los stickers de estas hojas. */
export async function preloadStickers(pages: readonly (Page | null)[]): Promise<void> {
  const files = new Set(pages.flatMap((p) => p?.stickers?.map(imageKey) ?? []))
  await Promise.all([...files].map((f) => loadSticker(f).catch(() => null)))
}

/**
 * Una hoja completa (papel, plantilla, tinta y stickers) en un canvas nuevo.
 * Tinta y stickers van en una capa aparte: la goma borra tinta, no el papel.
 */
export function renderPage(page: Page, pxPerMm: number): HTMLCanvasElement {
  const w = Math.max(1, Math.round(A4.w * pxPerMm))
  const h = Math.max(1, Math.round(A4.h * pxPerMm))
  const out = document.createElement('canvas')
  out.width = w
  out.height = h
  const ctx = out.getContext('2d')!
  const k = w / A4.w
  ctx.setTransform(k, 0, 0, k, 0, 0)
  const all = { x0: 0, y0: 0, x1: A4.w, y1: A4.h }
  drawTemplate(ctx, page.template, page.paperColor, k, all)
  if (page.strokes.length || page.stickers?.length) {
    const ink = document.createElement('canvas')
    ink.width = w
    ink.height = h
    const ictx = ink.getContext('2d')!
    ictx.setTransform(k, 0, 0, k, 0, 0)
    drawContent(ictx, page, null)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(ink, 0, 0)
  }
  return out
}
