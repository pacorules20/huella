import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { A4, type Page, type Stroke } from '@shared/types'
import { api, errorMessage } from '../../api'
import { notify } from '../../store/ui'
import { strokeSvgPath } from '../ink/geometry'
import { LOOKS, pageLayers, preloadStickers, renderPage, segmentStrokes } from '../ink/render'
import { stickerDataUrl } from '../stickers/images'
import { PageTemplate } from '../templates/PageTemplate'

/** Lado de una hoja exportada: una hoja, o el interior de la tapa (`null`). */
export type Side = Page | null

/** 300 ppp: calidad de impresión. */
const PNG_PX_PER_MM = 300 / 25.4

/** Una o dos hojas lado a lado, como PNG. */
export async function exportPng(sides: Side[], coverColor: string, name: string): Promise<void> {
  try {
    await preloadStickers(sides)
    const w = Math.round(A4.w * PNG_PX_PER_MM)
    const h = Math.round(A4.h * PNG_PX_PER_MM)
    const out = document.createElement('canvas')
    out.width = w * sides.length
    out.height = h
    const ctx = out.getContext('2d')!
    sides.forEach((page, i) => {
      if (page) ctx.drawImage(renderPage(page, PNG_PX_PER_MM), i * w, 0)
      else {
        ctx.fillStyle = coverColor
        ctx.fillRect(i * w, 0, w, h)
      }
    })
    const blob = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/png'))
    if (!blob) throw new Error('No se pudo generar la imagen')
    const file = await api.exporter.saveFile(new Uint8Array(await blob.arrayBuffer()), `${name}.png`)
    if (file) notify(`Exportado: ${file}`)
  } catch (e) {
    notify(`No se pudo exportar: ${errorMessage(e)}`, 'error')
  }
}

/**
 * Hojas a PDF. Cada elemento de `sheets` es una página del PDF con una o dos hojas
 * (todas del mismo ancho). Papel, plantilla y tinta quedan vectoriales.
 */
export async function exportPdf(sheets: Side[][], coverColor: string, name: string): Promise<void> {
  try {
    const perSheet = Math.max(...sheets.map((s) => s.length))
    const files = new Set(sheets.flat().flatMap((p) => p?.stickers?.map((s) => s.file) ?? []))
    const images = new Map<string, string>()
    for (const f of files) images.set(f, await stickerDataUrl(f).catch(() => ''))

    let n = 0
    const body = sheets
      .map((sides) => {
        const inner = sides
          .map((p) =>
            p ? pageSvg(p, `p${n++}`, images) : `<div class="cover" style="background:${esc(coverColor)}"></div>`
          )
          .join('')
        return `<section class="sheet">${inner}</section>`
      })
      .join('')
    const html = `<!doctype html><html><head><meta charset="utf-8"><style>
@page { size: ${A4.w * perSheet}mm ${A4.h}mm; margin: 0 }
html, body { margin: 0; padding: 0; }
.sheet { width: ${A4.w * perSheet}mm; height: ${A4.h}mm; display: flex; overflow: hidden; break-after: page; }
.sheet:last-child { break-after: auto; }
.sheet > svg, .cover { display: block; width: ${A4.w}mm; height: ${A4.h}mm; flex: none; }
</style></head><body>${body}</body></html>`
    const file = await api.exporter.savePdf(html, `${name}.pdf`)
    if (file) notify(`Exportado: ${file}`)
  } catch (e) {
    notify(`No se pudo exportar: ${errorMessage(e)}`, 'error')
  }
}

function pageSvg(page: Page, uid: string, images: Map<string, string>): string {
  // Ids propios por hoja: dos plantillas iguales en el mismo documento no comparten <pattern>.
  const template = renderToStaticMarkup(
    createElement(PageTemplate, { template: page.template, paperColor: page.paperColor })
  )
    .replace(/id="([^"]+)"/g, `id="${uid}-$1"`)
    .replace(/url\(#([^)]+)\)/g, `url(#${uid}-$1)`)
  // Tinta y stickers en el orden en que se agregaron, como en la vista: cada tramo de tinta
  // es su propia capa (con las gomas de arriba), y los stickers van entre medio.
  const layers = pageLayers(page)
  const content = layers.segments
    .map((_, i) => {
      const ink = inkSvg(segmentStrokes(layers, i), `${uid}-s${i}`)
      const s = layers.stickers[i]
      const href = s && images.get(s.file)
      if (!s || !href) return ink
      const deg = (s.rotation * 180) / Math.PI
      return `${ink}<image href="${href}" x="${-s.w / 2}" y="${-s.h / 2}" width="${s.w}" height="${s.h}" preserveAspectRatio="none" transform="translate(${s.x} ${s.y}) rotate(${deg})"/>`
    })
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${A4.w} ${A4.h}">${template}${content}</svg>`
}

/**
 * La tinta en una capa aislada (como el canvas). Cada goma es una máscara sobre todo lo
 * anterior: borra lo que ya estaba, y lo que se escribió después queda por encima.
 */
function inkSvg(strokes: readonly Stroke[], uid: string): string {
  let defs = ''
  let content = ''
  let m = 0
  for (const s of strokes) {
    const d = strokeSvgPath(s, s.points)
    if (!d) continue
    if (s.tool === 'eraser') {
      const id = `${uid}-e${m++}`
      defs += `<mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="${A4.w}" height="${A4.h}"><rect width="${A4.w}" height="${A4.h}" fill="#fff"/><path d="${d}" fill="#000"/></mask>`
      content = `<g mask="url(#${id})">${content}</g>`
      continue
    }
    const look = LOOKS[s.tool]
    const blend = s.tool === 'highlighter' ? ' style="mix-blend-mode:multiply"' : ''
    const alpha = look.alpha < 1 ? ` fill-opacity="${look.alpha}"` : ''
    content += `<path d="${d}" fill="${esc(s.color)}"${alpha}${blend}/>`
  }
  if (!content) return ''
  return `<defs>${defs}</defs><g style="isolation:isolate">${content}</g>`
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}
