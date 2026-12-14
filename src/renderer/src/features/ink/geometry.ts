import { getStroke, type StrokeOptions } from 'perfect-freehand'
import type { InkPoint, Stroke } from '@shared/types'

/**
 * perfect-freehand tiene umbrales internos pensados para píxeles; trabajar
 * directamente en mm (valores chicos) lo vuelve impreciso. Calculamos el
 * contorno en décimas de milímetro y lo escalamos de vuelta al construir el path.
 */
const K = 10

type StrokeLike = Pick<Stroke, 'tool' | 'size' | 'simulated'>

function optionsFor(stroke: StrokeLike, last: boolean): StrokeOptions {
  const size = stroke.size * K
  switch (stroke.tool) {
    case 'eraser':
      return { size, thinning: 0, smoothing: 0.5, streamline: 0.3, simulatePressure: false, last }
    case 'highlighter':
      // Punta ancha y pareja: la presión no cambia el grosor.
      return { size, thinning: 0, smoothing: 0.6, streamline: 0.55, simulatePressure: false, last }
    case 'pencil':
      return {
        size,
        thinning: 0.35,
        smoothing: 0.5,
        streamline: 0.35,
        simulatePressure: stroke.simulated,
        start: { cap: true, taper: 0 },
        end: { cap: true, taper: 0 },
        last
      }
    case 'pen':
      return {
        size,
        thinning: 0.6,
        smoothing: 0.55,
        streamline: 0.4,
        easing: (t) => t,
        simulatePressure: stroke.simulated,
        start: { cap: true, taper: 0 },
        end: { cap: true, taper: 0 },
        last
      }
  }
}

/** Contorno relleno de un trazo, en mm, listo para `ctx.fill()`. */
export function strokePath(stroke: StrokeLike, points: readonly InkPoint[], last: boolean): Path2D {
  const input = points.map(([x, y, p]) => [x * K, y * K, p])
  const outline = getStroke(input, optionsFor(stroke, last))
  const path = new Path2D()
  const n = outline.length
  if (n < 2) return path

  // Curvas cuadráticas por los puntos medios: contorno suave sin vértices.
  const [x0, y0] = outline[0]
  path.moveTo(x0 / K, y0 / K)
  for (let i = 0; i < n; i++) {
    const [ax, ay] = outline[i]
    const [bx, by] = outline[(i + 1) % n]
    path.quadraticCurveTo(ax / K, ay / K, (ax + bx) / (2 * K), (ay + by) / (2 * K))
  }
  path.closePath()
  return path
}
