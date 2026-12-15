import type { InkPoint, Mm } from '@shared/types'
import type { ShapeKind } from '../../store/tools'

/**
 * Formas geométricas como trazos comunes: una línea central densa (un punto cada pocas
 * décimas de mm) con presión pareja. Al ser trazos, se borran, se deshacen y se exportan
 * igual que lo escrito a mano.
 *
 * La línea central de un trazo se suaviza por los puntos medios: con puntos tan juntos,
 * las esquinas quedan casi exactas.
 */

/** Distancia entre puntos de la línea central, en mm. */
const STEP: Mm = 0.25
/** Presión fija de las formas: un grosor parejo, apenas por debajo del máximo. */
const PRESSURE = 0.7

type Pt = [Mm, Mm]

/** Agrega el tramo recto a→b (sin repetir a si ya está). */
function segment(out: Pt[], a: Pt, b: Pt): void {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / STEP))
  for (let i = out.length && out[out.length - 1] === a ? 1 : 0; i <= n; i++) {
    out.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])
  }
}

function polyline(pts: Pt[]): Pt[] {
  const out: Pt[] = []
  for (let i = 1; i < pts.length; i++) {
    if (out.length) out.pop() // el inicio del tramo es el final del anterior
    segment(out, pts[i - 1], pts[i])
  }
  return out
}

/** Ángulo enganchado a múltiplos de 15°. */
function snapAngle(a: Pt, b: Pt): Pt {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1])
  const step = Math.PI / 12
  const ang = Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) / step) * step
  return [a[0] + len * Math.cos(ang), a[1] + len * Math.sin(ang)]
}

/** Caja de a a b; con `square`, cuadrada (del lado mayor), hacia donde va b. */
function box(a: Pt, b: Pt, square: boolean): { x0: Mm; y0: Mm; x1: Mm; y1: Mm } {
  let [x1, y1] = b
  if (square) {
    const side = Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]))
    x1 = a[0] + Math.sign(b[0] - a[0] || 1) * side
    y1 = a[1] + Math.sign(b[1] - a[1] || 1) * side
  }
  return { x0: a[0], y0: a[1], x1, y1 }
}

/**
 * Línea central de una forma arrastrada de `a` a `b` (mm de la hoja).
 * `constrain` (Shift): líneas cada 15°, cuadrado, círculo, triángulo equilátero de caja cuadrada.
 * `size`: grosor del trazo, para la punta de la flecha.
 */
export function shapePoints(kind: ShapeKind, a: Pt, b: Pt, constrain: boolean, size: Mm): InkPoint[] {
  let pts: Pt[]
  switch (kind) {
    case 'line':
    case 'arrow': {
      const end = constrain ? snapAngle(a, b) : b
      pts = polyline([a, end])
      const len = Math.hypot(end[0] - a[0], end[1] - a[1])
      if (kind === 'arrow' && len > 0.5) {
        const head = Math.min(len * 0.4, Math.max(3.5, size * 5))
        const ang = Math.atan2(end[1] - a[1], end[0] - a[0])
        const wing = (s: number): Pt => [
          end[0] - head * Math.cos(ang + s * 0.45),
          end[1] - head * Math.sin(ang + s * 0.45)
        ]
        // Un solo trazo: punta → ala → punta → otra ala.
        pts = polyline([a, end, wing(1), end, wing(-1)])
      }
      break
    }
    case 'rect': {
      const { x0, y0, x1, y1 } = box(a, b, constrain)
      pts = polyline([
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
        [x0, y0]
      ])
      break
    }
    case 'triangle': {
      const { x0, y0, x1, y1 } = box(a, b, constrain)
      // La punta del lado donde se empezó a arrastrar.
      const apex: Pt = [(x0 + x1) / 2, y0]
      pts = polyline([apex, [x1, y1], [x0, y1], apex])
      break
    }
    case 'ellipse': {
      const { x0, y0, x1, y1 } = box(a, b, constrain)
      const cx = (x0 + x1) / 2
      const cy = (y0 + y1) / 2
      const rx = Math.abs(x1 - x0) / 2
      const ry = Math.abs(y1 - y0) / 2
      // Perímetro aproximado (Ramanujan) para repartir los puntos parejo.
      const per = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)))
      const n = Math.max(8, Math.ceil(per / STEP))
      pts = []
      // Arranca arriba y da una vuelta y un poquito más, para que el cierre no deje muesca.
      for (let i = 0; i <= n + 2; i++) {
        const t = -Math.PI / 2 + (i / n) * Math.PI * 2
        pts.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)])
      }
      break
    }
  }
  return pts.map(([x, y]) => [round2(x), round2(y), PRESSURE])
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}
