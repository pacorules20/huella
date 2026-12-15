import { create } from 'zustand'

/**
 * Ajustes del lápiz (tableta Wacom u otra): se guardan en este equipo, no en el vault,
 * porque dependen del hardware.
 */

/** Qué hace un botón lateral del lápiz. */
export type PenButtonAction = 'pan' | 'eraser' | 'none'

export const PEN_BUTTON_LABELS: Record<PenButtonAction, string> = {
  pan: 'Mover la hoja',
  eraser: 'Goma',
  none: 'Nada'
}

/** Cómo se ve el puntero sobre la hoja: una cruceta, o un círculo del tamaño de la punta. */
export type CursorStyle = 'cross' | 'circle'

export const CURSOR_LABELS: Record<CursorStyle, string> = {
  cross: 'Cruceta',
  circle: 'Círculo'
}

export interface PenSettings {
  /** -1 (firme: hay que apretar más) … 0 (lineal) … 1 (suave: con poco ya es grueso). */
  sensitivity: number
  /** Grosor mínimo, como fracción de la presión (0 … 0.5): aun apenas apoyado, el trazo se ve. */
  minPressure: number
  /** Botón de abajo (el más cerca de la punta). En Wacom llega como clic derecho. */
  lower: PenButtonAction
  /** Botón de arriba. En Wacom llega como botón del medio. */
  upper: PenButtonAction
  /** Puntero sobre la hoja con las herramientas de tinta. */
  cursor: CursorStyle
}

export const PEN_DEFAULTS: PenSettings = { sensitivity: 0, minPressure: 0.08, lower: 'pan', upper: 'eraser', cursor: 'cross' }

const STORAGE = 'huella.pen'

function load(): PenSettings {
  try {
    return { ...PEN_DEFAULTS, ...(JSON.parse(localStorage.getItem(STORAGE) ?? '{}') as Partial<PenSettings>) }
  } catch {
    return PEN_DEFAULTS
  }
}

export const usePen = create<PenSettings & { open: boolean }>(() => ({ ...load(), open: false }))

usePen.subscribe((s) => {
  const { sensitivity, minPressure, lower, upper, cursor } = s
  localStorage.setItem(STORAGE, JSON.stringify({ sensitivity, minPressure, lower, upper, cursor }))
})

export const setPen = (p: Partial<PenSettings>) => usePen.setState(p)

/** Presión del lápiz (0..1) después de la curva y el mínimo elegidos. */
export function mapPressure(raw: number, s: Pick<PenSettings, 'sensitivity' | 'minPressure'> = usePen.getState()): number {
  const p = Math.min(1, Math.max(0, raw))
  // Suave: exponente < 1 (sube rápido); firme: > 1.
  const curved = Math.pow(p, Math.pow(2, -s.sensitivity * 1.3))
  return s.minPressure + (1 - s.minPressure) * curved
}

/**
 * Qué quiere hacer el lápiz con este evento: dibujar, borrar (la goma de atrás del lápiz o
 * un botón puesto como goma), mover la hoja, o nada. Para mouse y dedo, siempre `draw`.
 */
export function penIntent(e: PointerEvent): 'draw' | 'eraser' | 'pan' | 'none' {
  if (e.pointerType !== 'pen') return 'draw'
  // La goma del otro extremo del lápiz: botón 5 (bit 32).
  if (e.button === 5 || e.buttons & 32) return 'eraser'
  const s = usePen.getState()
  if (e.button === 2 || e.buttons & 2) return s.lower === 'none' ? 'none' : s.lower
  if (e.button === 1 || e.buttons & 4) return s.upper === 'none' ? 'none' : s.upper
  return 'draw'
}
