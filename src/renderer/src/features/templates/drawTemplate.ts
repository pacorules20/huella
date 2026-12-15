import { A4, type TemplateRef } from '@shared/types'
import { customArea, customOptions } from '@shared/customTemplate'
import { templateInk, type TemplateInk } from './templates'
import { trackerPrims, type Prim } from './trackers'

/**
 * Plantillas dibujadas en canvas, en mm (el contexto ya viene transformado a la hoja).
 * Es la misma geometría que `PageTemplate.tsx` (SVG, que se usa en miniaturas y en el
 * paso de hoja), pero pintada directo en el canvas de la vista: hacer zoom no obliga
 * al navegador a volver a rasterizar ningún SVG.
 */

const W = 0.14 // grosor de línea, mm
/** Separación mínima en pantalla entre líneas (o puntos) de la trama. */
const MIN_GAP_PX = 4

/** Rectángulo visible de la hoja, en mm: lo de afuera no se dibuja. */
export interface MmRect {
  x0: number
  y0: number
  x1: number
  y1: number
}

/**
 * @param pxPerMm píxeles reales por mm: las líneas nunca quedan más finas que medio píxel.
 */
export function drawTemplate(
  ctx: CanvasRenderingContext2D,
  t: TemplateRef,
  paperColor: string,
  pxPerMm: number,
  vis: MmRect
): void {
  ctx.fillStyle = paperColor
  ctx.fillRect(0, 0, A4.w, A4.h)
  const spacing = t.id === 'custom' ? customOptions(t).spacing : Number(t.options?.spacing ?? 5)
  const ink = templateInk(paperColor)
  // Muy chica (miniaturas, zoom muy alejado), la trama queda a menos de un par de píxeles
  // y se vuelve un gris liso donde no se distingue el tipo de hoja: se dibuja una línea
  // (o punto) de cada tantas, para que entre ellas queden siempre unos píxeles de papel.
  const gap = spacing * Math.max(1, Math.ceil(MIN_GAP_PX / (spacing * pxPerMm)))
  // Nunca más fina que medio píxel (no desaparece al alejar), pero tampoco tan gruesa
  // que tape el papel.
  const lw = Math.min(Math.max(W, 0.5 / pxPerMm), gap * 0.08)
  // Si la línea se engrosó para que se vea, se aclara un poco para compensar (a mitad de
  // camino: con el tono exacto, en miniatura casi no se ve).
  ctx.save()
  ctx.globalAlpha = Math.sqrt(W / lw)
  switch (t.id) {
    case 'grid':
      grid(ctx, ink, spacing, gap, lw, vis)
      break
    case 'dots':
      ctx.globalAlpha = 1
      dots(ctx, ink, spacing, gap, pxPerMm, vis)
      break
    case 'lined':
      lined(ctx, ink, gap, lw, vis)
      break
    case 'weekly':
      weekly(ctx, ink, lw)
      break
    case 'cornell':
      cornell(ctx, ink, spacing, lw, vis)
      break
    case 'habits':
    case 'mood':
    case 'monthly':
    case 'review':
      prims(ctx, ink, trackerPrims(t.id), lw, pxPerMm)
      break
    case 'custom':
      custom(ctx, ink, t, gap, lw, pxPerMm, vis)
      break
  }
  ctx.restore()
}

function frame(spacing: number) {
  const mx = (A4.w % spacing) / 2 + spacing
  const my = (A4.h % spacing) / 2 + spacing
  return { mx, my, w: A4.w - 2 * mx, h: A4.h - 2 * my }
}

/** Líneas horizontales cada `spacing` mm entre `from` y `to`, solo las visibles. */
function hLines(
  ctx: CanvasRenderingContext2D,
  from: number,
  to: number,
  spacing: number,
  x1: number,
  x2: number,
  vis: MmRect
) {
  const start = Math.max(from, from + Math.ceil((vis.y0 - from) / spacing) * spacing)
  for (let y = start; y <= Math.min(to, vis.y1) + 0.01; y += spacing) {
    ctx.moveTo(x1, y)
    ctx.lineTo(x2, y)
  }
}

function grid(ctx: CanvasRenderingContext2D, c: TemplateInk, spacing: number, gap: number, lw: number, vis: MmRect) {
  const { mx, my, w, h } = frame(spacing)
  ctx.beginPath()
  hLines(ctx, my, my + h, gap, mx, mx + w, vis)
  const startX = mx + Math.max(0, Math.ceil((vis.x0 - mx) / gap)) * gap
  for (let x = startX; x <= Math.min(mx + w, vis.x1) + 0.01; x += gap) {
    ctx.moveTo(x, my)
    ctx.lineTo(x, my + h)
  }
  ctx.strokeStyle = c.line
  ctx.lineWidth = lw
  ctx.stroke()
}

function dots(
  ctx: CanvasRenderingContext2D,
  c: TemplateInk,
  spacing: number,
  gap: number,
  pxPerMm: number,
  vis: MmRect
) {
  const { mx, my, w, h } = frame(spacing)
  dotGrid(ctx, c, { x0: mx, y0: my, x1: mx + w, y1: my + h }, gap, pxPerMm, vis)
}

/**
 * Puntos redondos cada `gap` mm dentro de `area`, solo los visibles, en un único relleno.
 * Diámetro 0.6 mm (como una libreta punteada); al alejar nunca baja de ~1.2 px.
 */
function dotGrid(
  ctx: CanvasRenderingContext2D,
  c: TemplateInk,
  area: MmRect,
  gap: number,
  pxPerMm: number,
  vis: MmRect
) {
  const d = Math.min(Math.max(0.6, 1.2 / pxPerMm), gap * 0.2)
  const r = d / 2
  const alpha = ctx.globalAlpha
  ctx.fillStyle = c.dot
  // Mismo criterio que las líneas: un punto agrandado se aclara según su área (a mitad de camino).
  ctx.globalAlpha = Math.sqrt(0.6 / d)
  const x0 = area.x0 + Math.max(0, Math.ceil((vis.x0 - r - area.x0) / gap)) * gap
  const y0 = area.y0 + Math.max(0, Math.ceil((vis.y0 - r - area.y0) / gap)) * gap
  ctx.beginPath()
  for (let y = y0; y <= Math.min(area.y1, vis.y1 + r) + 0.01; y += gap) {
    for (let x = x0; x <= Math.min(area.x1, vis.x1 + r) + 0.01; x += gap) {
      ctx.moveTo(x + r, y)
      ctx.arc(x, y, r, 0, Math.PI * 2)
    }
  }
  ctx.fill()
  ctx.globalAlpha = alpha
}

function lined(ctx: CanvasRenderingContext2D, c: TemplateInk, spacing: number, lw: number, vis: MmRect) {
  ctx.beginPath()
  hLines(ctx, 28, A4.h - 12, spacing, 0, A4.w, vis)
  ctx.strokeStyle = c.line
  ctx.lineWidth = lw
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(25, 0)
  ctx.lineTo(25, A4.h)
  ctx.strokeStyle = c.margin
  ctx.lineWidth = Math.max(0.25, lw)
  ctx.stroke()
}

const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']

function weekly(ctx: CanvasRenderingContext2D, c: TemplateInk, lw: number) {
  const top = 30
  const bottom = A4.h - 10
  const row = (bottom - top) / DAYS.length
  ctx.beginPath()
  ctx.moveTo(12, 18)
  ctx.lineTo(A4.w - 12, 18)
  ctx.strokeStyle = c.line
  ctx.lineWidth = lw
  ctx.stroke()
  ctx.beginPath()
  for (let i = 0; i <= DAYS.length; i++) {
    const y = top + i * row
    ctx.moveTo(0, y)
    ctx.lineTo(A4.w, y)
  }
  ctx.lineWidth = lw * 1.4
  ctx.stroke()
  ctx.fillStyle = c.label
  ctx.font = '3px system-ui, sans-serif'
  const alpha = ctx.globalAlpha
  ctx.globalAlpha = 1 // el texto no se engrosa: va con su color de siempre
  DAYS.forEach((d, i) => ctx.fillText(d, 4, top + i * row + row - 3))
  ctx.globalAlpha = alpha
}

function cornell(ctx: CanvasRenderingContext2D, c: TemplateInk, spacing: number, lw: number, vis: MmRect) {
  const header = 28
  const summary = A4.h - 60
  const cue = 62
  ctx.beginPath()
  hLines(ctx, header + spacing, summary - spacing / 2, spacing, cue + 4, A4.w - 10, vis)
  ctx.strokeStyle = c.lineSoft
  ctx.lineWidth = lw
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(0, header)
  ctx.lineTo(A4.w, header)
  ctx.moveTo(cue, header)
  ctx.lineTo(cue, summary)
  ctx.moveTo(0, summary)
  ctx.lineTo(A4.w, summary)
  ctx.strokeStyle = c.line
  ctx.lineWidth = lw * 2
  ctx.stroke()
}

/** Plantilla propia: trama dentro de los márgenes, más margen vertical y encabezado. */
function custom(
  ctx: CanvasRenderingContext2D,
  c: TemplateInk,
  t: TemplateRef,
  gap: number,
  lw: number,
  pxPerMm: number,
  vis: MmRect
) {
  const o = customOptions(t)
  const a = customArea(o)
  if (o.pattern === 'dots') {
    dotGrid(ctx, c, a, gap, pxPerMm, vis)
  } else if (o.pattern === 'grid' || o.pattern === 'lines') {
    ctx.beginPath()
    const from = o.pattern === 'lines' ? a.y0 + o.spacing : a.y0
    hLines(ctx, from, a.y1, gap, a.x0, a.x1, vis)
    if (o.pattern === 'grid') {
      const startX = a.x0 + Math.max(0, Math.ceil((vis.x0 - a.x0) / gap)) * gap
      for (let x = startX; x <= Math.min(a.x1, vis.x1) + 0.01; x += gap) {
        ctx.moveTo(x, a.y0)
        ctx.lineTo(x, a.y1)
      }
    }
    ctx.strokeStyle = c.line
    ctx.lineWidth = lw
    ctx.stroke()
  }
  if (o.header > 0) {
    ctx.beginPath()
    ctx.moveTo(0, o.header)
    ctx.lineTo(A4.w, o.header)
    ctx.strokeStyle = c.line
    ctx.lineWidth = lw * 2
    ctx.stroke()
  }
  if (o.marginLine > 0) {
    ctx.beginPath()
    ctx.moveTo(o.marginLine, 0)
    ctx.lineTo(o.marginLine, A4.h)
    ctx.strokeStyle = c.margin
    ctx.lineWidth = Math.max(0.25, lw)
    ctx.stroke()
  }
}

/** Plantillas descritas como primitivas (hábitos, ánimo). */
function prims(ctx: CanvasRenderingContext2D, c: TemplateInk, list: Prim[], lw: number, pxPerMm: number) {
  const alpha = ctx.globalAlpha
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const p of list) {
    switch (p.t) {
      case 'line':
        ctx.beginPath()
        ctx.moveTo(p.x1, p.y1)
        ctx.lineTo(p.x2, p.y2)
        break
      case 'circle':
        ctx.beginPath()
        ctx.arc(p.cx, p.cy, p.r, 0, Math.PI * 2)
        break
      case 'quad':
        ctx.beginPath()
        ctx.moveTo(p.x1, p.y1)
        ctx.quadraticCurveTo(p.cx, p.cy, p.x2, p.y2)
        break
      case 'poly':
        ctx.beginPath()
        for (let i = 0; i < p.pts.length; i += 2) ctx.lineTo(p.pts[i], p.pts[i + 1])
        ctx.closePath()
        break
      case 'dot':
        ctx.beginPath()
        ctx.arc(p.x, p.y, Math.max(p.r, 0.5 / pxPerMm), 0, Math.PI * 2)
        ctx.fillStyle = c[p.color]
        ctx.fill()
        continue
      case 'text':
        ctx.globalAlpha = 1 // el texto no se engrosa: va con su color de siempre
        ctx.fillStyle = c.label
        ctx.font = `${p.size}px system-ui, sans-serif`
        ctx.textAlign = p.anchor === 'middle' ? 'center' : 'left'
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate((p.rot * Math.PI) / 180)
        ctx.fillText(p.s, 0, 0)
        ctx.restore()
        ctx.globalAlpha = alpha
        continue
    }
    ctx.strokeStyle = c[p.color]
    ctx.lineWidth = lw * p.w
    ctx.stroke()
  }
  ctx.textAlign = 'left'
  ctx.lineCap = 'butt'
  ctx.lineJoin = 'miter'
}
