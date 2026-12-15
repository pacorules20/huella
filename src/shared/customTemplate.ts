import { A4, type TemplateRef } from './types'

/**
 * Plantillas propias: una trama (cuadrícula, renglones o puntos) dentro de un área con
 * márgenes, más dos líneas opcionales (margen vertical y encabezado). Todo en mm.
 *
 * Se guardan como `TemplateRef` con `id: 'custom'` y estos campos en `options`, así la
 * hoja lleva su plantilla completa adentro y no depende de la biblioteca.
 */

export type CustomPattern = 'none' | 'grid' | 'lines' | 'dots'

export interface CustomOptions {
  name: string
  pattern: CustomPattern
  /** Separación de la trama. */
  spacing: number
  /** Márgenes: arriba, abajo, izquierda, derecha. */
  mt: number
  mb: number
  ml: number
  mr: number
  /** X de la línea de margen vertical (roja); 0 = sin línea. */
  marginLine: number
  /** Y de la línea de encabezado; 0 = sin línea. */
  header: number
  /** Id en la biblioteca, si salió de ahí. */
  tpl: string
}

export const SPACING = { min: 3, max: 20 } as const
const MAX_MARGIN = 80

export const DEFAULT_CUSTOM: CustomOptions = {
  name: 'Mi plantilla',
  pattern: 'lines',
  spacing: 8,
  mt: 25,
  mb: 12,
  ml: 0,
  mr: 0,
  marginLine: 25,
  header: 0,
  tpl: ''
}

const PATTERNS: CustomPattern[] = ['none', 'grid', 'lines', 'dots']

function num(v: unknown, fallback: number, min: number, max: number): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  if (!Number.isFinite(n)) return fallback
  return Math.round(Math.min(max, Math.max(min, n)) * 10) / 10
}

/** Lee (y acota) los parámetros: un archivo tocado a mano no puede romper el dibujo. */
export function customOptions(ref: TemplateRef | undefined): CustomOptions {
  const o = ref?.options ?? {}
  const d = DEFAULT_CUSTOM
  const pattern = PATTERNS.includes(o.pattern as CustomPattern) ? (o.pattern as CustomPattern) : d.pattern
  return {
    name: typeof o.name === 'string' && o.name.trim() ? o.name.trim().slice(0, 60) : d.name,
    pattern,
    spacing: num(o.spacing, d.spacing, SPACING.min, SPACING.max),
    mt: num(o.mt, d.mt, 0, MAX_MARGIN),
    mb: num(o.mb, d.mb, 0, MAX_MARGIN),
    ml: num(o.ml, d.ml, 0, MAX_MARGIN),
    mr: num(o.mr, d.mr, 0, MAX_MARGIN),
    marginLine: num(o.marginLine, d.marginLine, 0, A4.w - 10),
    header: num(o.header, d.header, 0, A4.h - 10),
    tpl: typeof o.tpl === 'string' ? o.tpl.slice(0, 64) : ''
  }
}

export function customRef(o: CustomOptions): TemplateRef {
  return { id: 'custom', options: { ...o } }
}

/** Área de la trama, en mm. En cuadrícula y puntos se ajusta a un múltiplo de la separación. */
export function customArea(o: CustomOptions): { x0: number; y0: number; x1: number; y1: number } {
  const x0 = o.ml
  const y0 = o.mt
  let x1 = Math.max(x0, A4.w - o.mr)
  let y1 = Math.max(y0, A4.h - o.mb)
  if (o.pattern === 'grid' || o.pattern === 'dots') {
    x1 = x0 + Math.floor((x1 - x0) / o.spacing + 1e-6) * o.spacing
    y1 = y0 + Math.floor((y1 - y0) / o.spacing + 1e-6) * o.spacing
  }
  return { x0, y0, x1, y1 }
}
