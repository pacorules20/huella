import { A4 } from '@shared/types'

/**
 * Grano del lápiz.
 *
 * Sale de un ruido que se repite cada `TILE_MM` mm y queda fijo a la hoja
 * (no al trazo): dos pasadas de lápiz por el mismo lugar dejan el mismo blanco en los
 * mismos huecos, como el diente del papel. El ruido es determinista, así la vista, el PNG
 * y el PDF dan exactamente lo mismo.
 */

/** Lado del mosaico, en px y en mm (16 px por mm: el grano fino mide ~0.2 mm). */
const TILE_PX = 256
export const TILE_MM = 16

/** PRNG chico y determinista (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Ruido de valor que se repite en el borde del mosaico: `cell` px por celda (divide a TILE_PX). */
function valueNoise(cell: number, seed: number): Float32Array {
  const n = TILE_PX / cell
  const rand = rng(seed)
  const grid = Float32Array.from({ length: n * n }, rand)
  const out = new Float32Array(TILE_PX * TILE_PX)
  const smooth = (t: number) => t * t * (3 - 2 * t)
  for (let y = 0; y < TILE_PX; y++) {
    const gy = y / cell
    const y0 = Math.floor(gy) % n
    const y1 = (y0 + 1) % n
    const ty = smooth(gy - Math.floor(gy))
    for (let x = 0; x < TILE_PX; x++) {
      const gx = x / cell
      const x0 = Math.floor(gx) % n
      const x1 = (x0 + 1) % n
      const tx = smooth(gx - Math.floor(gx))
      const a = grid[y0 * n + x0] + (grid[y0 * n + x1] - grid[y0 * n + x0]) * tx
      const b = grid[y1 * n + x0] + (grid[y1 * n + x1] - grid[y1 * n + x0]) * tx
      out[y * TILE_PX + x] = a + (b - a) * ty
    }
  }
  return out
}

function mix(layers: [Float32Array, number][]): Float32Array {
  const out = new Float32Array(TILE_PX * TILE_PX)
  for (const [noise, w] of layers) for (let i = 0; i < out.length; i++) out[i] += noise[i] * w
  return out
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

let grainCache: Float32Array | null = null

/** Cuánto pigmento deja el lápiz en cada punto (0..1): casi todo, salvo en los huecos del papel. */
function pencilGrain(): Float32Array {
  if (grainCache) return grainCache
  // Fibras finas (lo que más se ve), un poco de grumo mediano y una variación muy suave.
  const n = mix([
    [valueNoise(2, 11), 0.45],
    [valueNoise(4, 23), 0.3],
    [valueNoise(16, 37), 0.15],
    [valueNoise(64, 41), 0.1]
  ])
  grainCache = n.map((v) => 0.3 + 0.7 * smoothstep(0.22, 0.58, v))
  return grainCache
}

function tileCanvas(fill: (data: Uint8ClampedArray) => void): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = TILE_PX
  c.height = TILE_PX
  const ctx = c.getContext('2d')!
  const img = ctx.createImageData(TILE_PX, TILE_PX)
  fill(img.data)
  ctx.putImageData(img, 0, 0)
  return c
}

/** El mosaico, escalado a mm del contexto en el que se pinta. */
function asPattern(ctx: CanvasRenderingContext2D, tile: HTMLCanvasElement): CanvasPattern {
  const p = ctx.createPattern(tile, 'repeat')!
  p.setTransform(new DOMMatrix().scale(TILE_MM / TILE_PX))
  return p
}

function rgbOf(color: string): [number, number, number] {
  const c = document.createElement('canvas').getContext('2d')!
  c.fillStyle = color
  const hex = c.fillStyle // siempre #rrggbb (o rgba(...) si trae transparencia)
  if (hex.startsWith('#')) return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]
  const m = hex.match(/[\d.]+/g) ?? ['0', '0', '0']
  return [Number(m[0]), Number(m[1]), Number(m[2])]
}

/** Mosaicos de lápiz por color (los colores en uso son pocos). */
const pencilTiles = new Map<string, HTMLCanvasElement>()

/**
 * Relleno del lápiz: su color, con el grano como transparencia. Se usa en lugar del color
 * liso con el contexto ya en mm de la hoja.
 */
export function pencilFill(ctx: CanvasRenderingContext2D, color: string): CanvasPattern {
  let tile = pencilTiles.get(color)
  if (!tile) {
    const [r, g, b] = rgbOf(color)
    const grain = pencilGrain()
    tile = tileCanvas((d) => {
      for (let i = 0; i < grain.length; i++) {
        d[i * 4] = r
        d[i * 4 + 1] = g
        d[i * 4 + 2] = b
        d[i * 4 + 3] = Math.round(grain[i] * 255)
      }
    })
    pencilTiles.set(color, tile)
    while (pencilTiles.size > 24) pencilTiles.delete(pencilTiles.keys().next().value!)
  }
  return asPattern(ctx, tile)
}

// ── Para el PDF (SVG) ─────────────────────────────────────

let grainMaskUrl: string | null = null

/** Definición SVG del grano, una sola vez por documento: `url(#huella-pencil)`, máscara para los trazos de lápiz. */
export function textureDefsSvg(): string {
  if (!grainMaskUrl) {
    const grain = pencilGrain()
    // Máscara por luminancia: blanco = pigmento, negro = hueco del papel.
    grainMaskUrl = tileCanvas((d) => {
      for (let i = 0; i < grain.length; i++) {
        const v = Math.round(grain[i] * 255)
        d[i * 4] = v
        d[i * 4 + 1] = v
        d[i * 4 + 2] = v
        d[i * 4 + 3] = 255
      }
    }).toDataURL('image/png')
  }
  const tile = (id: string, href: string) =>
    `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${TILE_MM}" height="${TILE_MM}"><image href="${href}" width="${TILE_MM}" height="${TILE_MM}" preserveAspectRatio="none"/></pattern>`
  return (
    `<svg width="0" height="0" style="position:absolute"><defs>` +
    tile('huella-pencil-tile', grainMaskUrl) +
    `<mask id="huella-pencil" maskUnits="userSpaceOnUse" x="0" y="0" width="${A4.w}" height="${A4.h}"><rect width="${A4.w}" height="${A4.h}" fill="url(#huella-pencil-tile)"/></mask>` +
    `</defs></svg>`
  )
}
