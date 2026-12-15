import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { A4, type Page, type Stroke } from '@shared/types'
import { api, errorMessage } from '../../api'
import { notify } from '../../store/ui'
import { strokeSvgPath } from '../ink/geometry'
import { textSvg } from '../ink/text'
import { LOOKS, pageLayers, preloadStickers, renderPage, segmentStrokes } from '../ink/render'
import { imageKey, loadSticker, photoBorder, photoSize, stickerDataUrl } from '../stickers/images'
import { PageTemplate } from '../templates/PageTemplate'
import { textureDefsSvg } from '../ink/texture'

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
    const keys = new Set(sheets.flat().flatMap((p) => p?.stickers?.map(imageKey) ?? []))
    const images: Images = new Map()
    for (const k of keys) {
      const href = await stickerDataUrl(k).catch(() => '')
      const bmp = await loadSticker(k).catch(() => null)
      images.set(k, { href, width: bmp?.width ?? 1, height: bmp?.height ?? 1 })
    }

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
</style></head><body>${textureDefsSvg()}${body}</body></html>`
    const file = await api.exporter.savePdf(html, `${name}.pdf`)
    if (file) notify(`Exportado: ${file}`)
  } catch (e) {
    notify(`No se pudo exportar: ${errorMessage(e)}`, 'error')
  }
}

/** Imágenes de stickers y fotos para el PDF: su data URL y su tamaño en px (para el borde de las fotos). */
type Images = Map<string, { href: string; width: number; height: number }>

function pageSvg(page: Page, uid: string, images: Images): string {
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
      const img = s && images.get(imageKey(s))
      if (!s || !img?.href) return ink
      const deg = (s.rotation * 180) / Math.PI
      const place = `transform="translate(${s.x} ${s.y}) rotate(${deg})"`
      if (s.kind !== 'photo') {
        return `${ink}<image href="${img.href}" x="${-s.w / 2}" y="${-s.h / 2}" width="${s.w}" height="${s.h}" preserveAspectRatio="none" ${place}/>`
      }
      // Foto: el mismo borde blanco que en la vista (ver drawPhoto).
      const full = photoSize(img)
      const bx = (s.w * photoBorder(img)) / full.width
      const by = (s.h * photoBorder(img)) / full.height
      const line = Math.min(s.w, s.h) * 0.004
      return `${ink}<g ${place}><rect x="${-s.w / 2}" y="${-s.h / 2}" width="${s.w}" height="${s.h}" fill="#fdfdfb" stroke="rgba(0,0,0,0.14)" stroke-width="${line}"/><image href="${img.href}" x="${-s.w / 2 + bx}" y="${-s.h / 2 + by}" width="${s.w - 2 * bx}" height="${s.h - 2 * by}" preserveAspectRatio="none"/></g>`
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
    if (s.tool === 'text') {
      if (s.text) content += textSvg(s, ` fill="${esc(s.color)}"`)
      continue
    }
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
    const grain = s.tool === 'pencil' ? ' mask="url(#huella-pencil)"' : ''
    content += `<path d="${d}" fill="${esc(s.color)}"${alpha}${blend}${grain}/>`
  }
  if (!content) return ''
  return `<defs>${defs}</defs><g style="isolation:isolate">${content}</g>`
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
}
