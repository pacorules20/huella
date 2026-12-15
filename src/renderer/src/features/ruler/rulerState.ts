import { create } from 'zustand'
import type { Mm } from '@shared/types'

/** Medidas de la regla, en mm: como una regla de 20 cm transparente. */
export const RULER_LEN: Mm = 210
export const RULER_WIDTH: Mm = 26

/** Dónde está la regla: centro en mm del spread y giro en radianes. */
export interface RulerPos {
  x: Mm
  y: Mm
  angle: number
}

/**
 * `on`: la regla está a la vista (la tinta que arranca junto a su borde sale recta).
 * `pos`: dónde quedó; al mostrarla por primera vez, la vista la pone en el centro.
 */
export const useRuler = create<{ on: boolean; pos: RulerPos | null }>(() => ({ on: false, pos: null }))

export function toggleRuler(): void {
  useRuler.setState((s) => ({ on: !s.on }))
}

/**
 * Si un trazo que arranca en `p` (mm del spread) va pegado a la regla, la recta por la que
 * se desliza: un punto y la dirección del borde, corrida `r` mm (el radio del trazo) hacia
 * afuera para que la tinta toque el borde. `reach`: hasta qué distancia del borde engancha.
 */
export function rulerEdge(
  pos: RulerPos,
  p: { x: Mm; y: Mm },
  r: Mm,
  reach: Mm
): { ox: Mm; oy: Mm; dx: number; dy: number } | null {
  const ux = Math.cos(pos.angle)
  const uy = Math.sin(pos.angle)
  const nx = -uy
  const ny = ux
  const px = p.x - pos.x
  const py = p.y - pos.y
  const along = px * ux + py * uy
  const across = px * nx + py * ny
  if (Math.abs(along) > RULER_LEN / 2 + reach) return null
  const off = Math.abs(across) - RULER_WIDTH / 2
  if (off < -reach || off > reach) return null
  const side = Math.sign(across) || 1
  const d = side * (RULER_WIDTH / 2 + r)
  return { ox: pos.x + nx * d, oy: pos.y + ny * d, dx: ux, dy: uy }
}
