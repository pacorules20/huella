import type { InkPoint, Mm, Stroke, Tool } from '@shared/types'

/**
 * Geometría del trazo.
 *
 * El trazo se arma como una cadena de discos (muestras de la línea central, con
 * radio según la presión) unidos por las tangentes exteriores de cada par. La
 * unión de todo eso es la tinta: la punta siempre es redonda y termina
 * exactamente en el último punto, sin muescas cuando el lápiz frena y tiembla.
 *
 * La línea central se divide en segmentos (curvas por los puntos medios). Cada
 * segmento depende solo de tres puntos, así que mientras se dibuja se puede
 * pintar cada segmento una sola vez y redibujar únicamente la punta.
 */

type StrokeLike = Pick<Stroke, 'tool' | 'size'>

export interface Disc {
  x: Mm
  y: Mm
  r: Mm
}

/** Cuánto afecta la presión al grosor: 0 = nada, 1 = de cero al grosor completo. */
const THINNING: Record<Tool, number> = { pen: 0.55, pencil: 0.4, marker: 0.12, highlighter: 0, eraser: 0, text: 0 }

function radiusFor(stroke: StrokeLike, pressure: number): Mm {
  const t = THINNING[stroke.tool]
  // Curva suave: con poca presión ya se nota tinta; apretar fuerte engrosa sin saturar de golpe.
  const p = Math.sqrt(Math.min(1, Math.max(0, pressure)))
  return (stroke.size / 2) * (1 - t + t * p)
}

/**
 * Distancia entre muestras de la línea central. Las tangentes cubren el espacio
 * entre discos, así que alcanza con que la curva no se vea facetada.
 */
function stepFor(stroke: StrokeLike): Mm {
  return Math.min(0.6, Math.max(0.2, stroke.size * 0.4))
}

export function firstDisc(stroke: StrokeLike, points: readonly InkPoint[]): Disc {
  const [x, y, p] = points[0]
  return { x, y, r: radiusFor(stroke, p) }
}

/** Cantidad de segmentos de la línea central para `n` puntos. */
export function segmentCount(n: number): number {
  return n <= 1 ? 0 : n === 2 ? 1 : n
}

/**
 * Segmentos que ya no van a cambiar: el último punto puede ser provisorio
 * (se reemplaza mientras el lápiz se mueve), y los dos últimos segmentos dependen de él.
 */
export function stableSegmentCount(n: number): number {
  return n >= 3 ? n - 2 : 0
}

/** Discos del segmento `i` (sin el disco inicial, que es el final del segmento anterior). */
export function segmentDiscs(stroke: StrokeLike, points: readonly InkPoint[], i: number, out: Disc[] = []): Disc[] {
  const n = points.length
  const step = stepFor(stroke)
  const mid = (a: InkPoint, b: InkPoint): InkPoint => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]

  const line = (a: InkPoint, b: InkPoint) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step))
    for (let s = 1; s <= steps; s++) {
      const t = s / steps
      out.push({
        x: a[0] + (b[0] - a[0]) * t,
        y: a[1] + (b[1] - a[1]) * t,
        r: radiusFor(stroke, a[2] + (b[2] - a[2]) * t)
      })
    }
  }

  const quad = (a: InkPoint, c: InkPoint, b: InkPoint) => {
    const len =
      (Math.hypot(c[0] - a[0], c[1] - a[1]) + Math.hypot(b[0] - c[0], b[1] - c[1]) + Math.hypot(b[0] - a[0], b[1] - a[1])) / 2
    const steps = Math.max(1, Math.ceil(len / step))
    for (let s = 1; s <= steps; s++) {
      const t = s / steps
      const u = 1 - t
      out.push({
        x: u * u * a[0] + 2 * u * t * c[0] + t * t * b[0],
        y: u * u * a[1] + 2 * u * t * c[1] + t * t * b[1],
        // La presión sigue la misma curva que la posición.
        r: radiusFor(stroke, u * u * a[2] + 2 * u * t * c[2] + t * t * b[2])
      })
    }
  }

  if (n === 2) line(points[0], points[1])
  else if (i === 0) line(points[0], mid(points[0], points[1]))
  else if (i === n - 1) line(mid(points[n - 2], points[n - 1]), points[n - 1])
  else quad(mid(points[i - 1], points[i]), points[i], mid(points[i], points[i + 1]))
  return out
}

/** Agrega al path los discos y los puentes tangentes desde `prev` (el disco anterior, ya dibujado). */
export function addDiscs(path: Path2D, discs: readonly Disc[], prev: Disc | null): void {
  for (const d of discs) {
    path.moveTo(d.x + d.r, d.y)
    path.arc(d.x, d.y, d.r, 0, Math.PI * 2)
    if (prev) addBridge(path, prev, d)
    prev = d
  }
}

/** Cuadrilátero tangente entre dos discos (se omite si uno contiene al otro). */
function addBridge(path: Path2D, a: Disc, b: Disc): void {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const d = Math.hypot(dx, dy)
  if (d <= Math.abs(a.r - b.r) + 1e-6) return
  const theta = Math.atan2(dy, dx)
  const alpha = Math.acos((a.r - b.r) / d)
  const c1 = Math.cos(theta + alpha)
  const s1 = Math.sin(theta + alpha)
  const c2 = Math.cos(theta - alpha)
  const s2 = Math.sin(theta - alpha)
  // Mismo sentido de giro que los círculos: con relleno "nonzero" las
  // superposiciones nunca se anulan entre sí, así que no quedan huecos.
  path.moveTo(a.x + a.r * c2, a.y + a.r * s2)
  path.lineTo(b.x + b.r * c2, b.y + b.r * s2)
  path.lineTo(b.x + b.r * c1, b.y + b.r * s1)
  path.lineTo(a.x + a.r * c1, a.y + a.r * s1)
  // Sin closePath: el relleno ya cierra cada contorno, y closePath es ~8 veces más lento.
}

/** Todos los discos del trazo, en orden. */
export function strokeDiscs(stroke: StrokeLike, points: readonly InkPoint[]): Disc[] {
  if (points.length === 0) return []
  const out = [firstDisc(stroke, points)]
  const count = segmentCount(points.length)
  for (let i = 0; i < count; i++) segmentDiscs(stroke, points, i, out)
  return out
}

/** La tinta completa de un trazo, en mm, lista para `ctx.fill()` (relleno nonzero, de una sola vez). */
export function strokePath(stroke: StrokeLike, points: readonly InkPoint[]): Path2D {
  const path = new Path2D()
  addDiscs(path, strokeDiscs(stroke, points), null)
  return path
}

/**
 * La tinta de un trazo como `d` de un path SVG (para exportar a PDF vectorial).
 * Mismo sentido de giro que en canvas: con `fill-rule="nonzero"` no quedan huecos.
 */
export function strokeSvgPath(stroke: StrokeLike, points: readonly InkPoint[]): string {
  const f = (n: number) => (Math.round(n * 100) / 100).toString()
  const out: string[] = []
  let prev: Disc | null = null
  for (const d of strokeDiscs(stroke, points)) {
    out.push(`M${f(d.x + d.r)} ${f(d.y)}A${f(d.r)} ${f(d.r)} 0 1 1 ${f(d.x - d.r)} ${f(d.y)}A${f(d.r)} ${f(d.r)} 0 1 1 ${f(d.x + d.r)} ${f(d.y)}Z`)
    if (prev) {
      const dx = d.x - prev.x
      const dy = d.y - prev.y
      const dist = Math.hypot(dx, dy)
      if (dist > Math.abs(prev.r - d.r) + 1e-6) {
        const theta = Math.atan2(dy, dx)
        const alpha = Math.acos((prev.r - d.r) / dist)
        const p = (c: Disc, a: number) => `${f(c.x + c.r * Math.cos(a))} ${f(c.y + c.r * Math.sin(a))}`
        out.push(`M${p(prev, theta - alpha)}L${p(d, theta - alpha)}L${p(d, theta + alpha)}L${p(prev, theta + alpha)}Z`)
      }
    }
    prev = d
  }
  return out.join('')
}
