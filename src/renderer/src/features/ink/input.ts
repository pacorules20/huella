import type { InkPoint, Mm } from '@shared/types'

/**
 * Limpieza de la entrada del lápiz, antes de guardar los puntos.
 *
 * Al frenar o levantar el lápiz, el digitalizador manda muchos puntos casi
 * encimados, con temblor y con la presión cayendo. Se descartan los que están
 * demasiado cerca del último punto fijo, pero el último siempre sigue al lápiz
 * (es un punto "provisorio" que se reemplaza), así la punta no queda atrás.
 */

/** Distancia mínima entre puntos fijos, en mm. */
export const MIN_STEP: Mm = 0.15

/** Cuánto pesa la presión anterior al suavizar (0 = sin suavizado). */
const PRESSURE_SMOOTHING = 0.45

export interface InputState {
  /** Si el último punto es provisorio (demasiado cerca del anterior para quedar fijo). */
  tail: boolean
}

export function appendPoint(points: InkPoint[], raw: InkPoint, state: InputState): void {
  const n = points.length
  if (n === 0) {
    points.push(raw)
    return
  }
  const last = points[n - 1]
  const pressure = round2(last[2] * PRESSURE_SMOOTHING + raw[2] * (1 - PRESSURE_SMOOTHING))
  const p: InkPoint = [raw[0], raw[1], pressure]
  const anchor = state.tail ? points[n - 2] : last

  if (Math.hypot(p[0] - anchor[0], p[1] - anchor[1]) < MIN_STEP) {
    if (state.tail) points[n - 1] = p
    else {
      points.push(p)
      state.tail = true
    }
    return
  }
  if (state.tail) {
    points[n - 1] = p
    state.tail = false
  } else points.push(p)
}

/**
 * Presión simulada para mouse y dedo: más rápido, más fino, como una lapicera
 * real que apenas toca el papel. `speed` en mm/ms.
 */
export function simulatedPressure(speed: number): number {
  return 0.35 + 0.5 * Math.exp(-speed * 4)
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100
}
