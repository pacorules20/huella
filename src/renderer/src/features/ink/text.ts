import type { Mm, Stroke } from '@shared/types'
import type { MmRect } from '../templates/drawTemplate'

/**
 * Texto escrito con el teclado. Se guarda como un trazo más (`tool: 'text'`): queda apilado
 * en el orden en que se escribió, la goma lo borra por área como a la tinta, y una vez
 * puesto no se edita ni se mueve (como lo escrito a mano).
 *
 *  - `points[0]`: esquina de arriba a la izquierda de la primera línea, en mm de la hoja.
 *  - `size`: tamaño de la letra (alto del renglón sin interlineado), en mm.
 *  - `text`: el texto, con `\n` entre líneas.
 */

export const TEXT_FONT = '"Inter", "Segoe UI", "Helvetica Neue", Arial, system-ui, sans-serif'
/** Interlineado, relativo al tamaño de la letra (el mismo en el editor, la hoja y el PDF). */
export const TEXT_LINE_HEIGHT = 1.25

let metrics: { ascent: number; descent: number } | null = null

/** Ascendente y descendente de la fuente, relativos al tamaño (como los usa el CSS para ubicar el renglón). */
function fontMetrics(): { ascent: number; descent: number } {
  if (metrics) return metrics
  const ctx = document.createElement('canvas').getContext('2d')!
  ctx.font = `100px ${TEXT_FONT}`
  const m = ctx.measureText('Hg')
  const ascent = (m.fontBoundingBoxAscent || 80) / 100
  const descent = (m.fontBoundingBoxDescent || 20) / 100
  // Si la fuente todavía no cargó, la medida es de la de reemplazo: no se guarda.
  if (document.fonts?.status === 'loaded') metrics = { ascent, descent }
  return { ascent, descent }
}

export function textLines(stroke: Stroke): string[] {
  return (stroke.text ?? '').split('\n')
}

/** Línea de base del renglón `i` (mm desde el borde de arriba del texto), igual que la ubica el CSS. */
export function baselineOf(size: Mm, i: number): Mm {
  const { ascent, descent } = fontMetrics()
  const lh = size * TEXT_LINE_HEIGHT
  return i * lh + (lh - (ascent + descent) * size) / 2 + ascent * size
}

let measureCtx: CanvasRenderingContext2D | null = null

/** Rectángulo que ocupa un texto, en mm de la hoja. */
export function textBox(stroke: Stroke): MmRect {
  measureCtx ??= document.createElement('canvas').getContext('2d')!
  measureCtx.font = `${stroke.size * 10}px ${TEXT_FONT}`
  const lines = textLines(stroke)
  const w = Math.max(0, ...lines.map((l) => measureCtx!.measureText(l).width / 10))
  const [x, y] = stroke.points[0] ?? [0, 0]
  return { x0: x, y0: y, x1: x + w, y1: y + lines.length * stroke.size * TEXT_LINE_HEIGHT }
}

/** Dibuja un texto (el contexto ya viene en mm de la hoja, con color, opacidad y composición puestos). */
export function fillText(ctx: CanvasRenderingContext2D, stroke: Stroke): void {
  const [x, y] = stroke.points[0] ?? [0, 0]
  ctx.font = `${stroke.size}px ${TEXT_FONT}`
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  textLines(stroke).forEach((line, i) => {
    if (line) ctx.fillText(line, x, y + baselineOf(stroke.size, i))
  })
}

/** El texto como SVG (para el PDF), con la misma ubicación que en la hoja. */
export function textSvg(stroke: Stroke, attrs: string): string {
  const [x, y] = stroke.points[0] ?? [0, 0]
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
  const spans = textLines(stroke)
    .map((line, i) => (line ? `<tspan x="${x}" y="${round(y + baselineOf(stroke.size, i))}">${esc(line)}</tspan>` : ''))
    .join('')
  return `<text font-family='${TEXT_FONT}' font-size="${stroke.size}" xml:space="preserve"${attrs}>${spans}</text>`
}

const round = (v: number) => Math.round(v * 100) / 100
