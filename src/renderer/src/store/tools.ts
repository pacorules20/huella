import { create } from 'zustand'
import type { Mm, Tool } from '@shared/types'
import type { ToolState } from '../features/ink/InkEngine'

/** Paleta corta, como las lapiceras de una cartuchera. */
export const INK_COLORS = [
  { name: 'Negro', value: '#1f1d1b' },
  { name: 'Azul', value: '#2948c2' },
  { name: 'Rojo', value: '#d03b35' },
  { name: 'Verde', value: '#2f7d4f' },
  { name: 'Celeste', value: '#3c8fd6' },
  { name: 'Grafito', value: '#6a6762' },
  { name: 'Blanco', value: '#f4f2ec' }
] as const

/** Tinta por defecto según el papel: negra en papel claro, blanca en papel oscuro. */
export const DEFAULT_INK = { light: INK_COLORS[0].value, dark: INK_COLORS[6].value }

export const HIGHLIGHTER_COLORS = [
  { name: 'Amarillo', value: '#f5cf2f' },
  { name: 'Rosa', value: '#f28cb5' },
  { name: 'Verde', value: '#8fde84' },
  { name: 'Celeste', value: '#86cdf2' },
  { name: 'Naranja', value: '#ffad5a' }
] as const

export const SIZES: Record<Tool, Mm[]> = {
  pen: [0.5, 0.9, 1.6],
  pencil: [0.3, 0.55, 0.9],
  marker: [2.4, 3.6, 5.5],
  highlighter: [4, 6, 9],
  eraser: [4, 10],
  /** Tamaño de la letra: ~11, 17 y 25 pt. */
  text: [4, 6, 9]
}

export const TOOL_LABELS: Record<Tool, string> = {
  pen: 'Lapicera',
  pencil: 'Lápiz',
  marker: 'Fibrón',
  highlighter: 'Resaltador',
  eraser: 'Goma',
  text: 'Texto'
}

/**
 * Qué hace arrastrar sobre la hoja: escribir con la herramienta elegida, mover la vista
 * (mano) o dibujar una forma con la tinta de la herramienta elegida.
 */
export type Mode = 'ink' | 'hand' | 'shape'

export type ShapeKind = 'line' | 'arrow' | 'rect' | 'ellipse' | 'triangle'

export const SHAPE_LABELS: Record<ShapeKind, string> = {
  line: 'Línea',
  arrow: 'Flecha',
  rect: 'Rectángulo',
  ellipse: 'Elipse',
  triangle: 'Triángulo'
}

interface ToolsStore {
  mode: Mode
  shape: ShapeKind
  tool: Tool
  inkColor: string
  highlighterColor: string
  sizeIndex: Record<Tool, number>
  canUndo: boolean
  setMode: (m: Mode) => void
  setShape: (k: ShapeKind) => void
  setTool: (t: Tool) => void
  setColor: (c: string) => void
  setSize: (i: number) => void
  setCanUndo: (v: boolean) => void
}

export const useTools = create<ToolsStore>((set, get) => ({
  mode: 'ink',
  shape: 'line',
  tool: 'pen',
  inkColor: INK_COLORS[0].value,
  highlighterColor: HIGHLIGHTER_COLORS[0].value,
  sizeIndex: { pen: 1, pencil: 1, marker: 1, highlighter: 1, eraser: 0, text: 0 },
  canUndo: false,
  // Las formas se dibujan con tinta: con la goma en la mano, pasan a la lapicera.
  // Las formas se dibujan con tinta: con la goma o el texto en la mano, pasan a la lapicera.
  setMode: (mode) => set(mode === 'shape' && !inks(get().tool) ? { mode, tool: 'pen' } : { mode }),
  setShape: (shape) => set({ shape, mode: 'shape', tool: inks(get().tool) ? get().tool : 'pen' }),
  setTool: (tool) => set({ tool, mode: 'ink' }),
  setColor: (color) => {
    const { tool } = get()
    if (tool === 'highlighter') set({ highlighterColor: color })
    // Elegir un color con la goma en la mano vuelve a la lapicera.
    else if (tool === 'eraser') set({ inkColor: color, tool: 'pen', mode: get().mode === 'hand' ? 'hand' : 'ink' })
    else set({ inkColor: color })
  },
  setSize: (i) => {
    const { tool, sizeIndex } = get()
    if (i >= 0 && i < SIZES[tool].length) set({ sizeIndex: { ...sizeIndex, [tool]: i } })
  },
  setCanUndo: (canUndo) => set({ canUndo })
}))

/** Herramientas que dejan un trazo a mano (las que sirven para dibujar formas). */
function inks(tool: Tool): boolean {
  return tool !== 'eraser' && tool !== 'text'
}

export function colorsFor(tool: Tool) {
  return tool === 'highlighter' ? HIGHLIGHTER_COLORS : INK_COLORS
}

/**
 * La herramienta elegida; con `'eraser'`, la goma con su tamaño (la punta de atrás del lápiz).
 * En modo formas, lleva además la forma a dibujar.
 */
export function currentToolState(override?: 'eraser'): ToolState {
  const s = useTools.getState()
  const tool = override ?? s.tool
  const size = SIZES[tool][s.sizeIndex[tool]]
  const color = tool === 'highlighter' ? s.highlighterColor : tool === 'eraser' ? '#000' : s.inkColor
  const shape = s.mode === 'shape' && !override && inks(tool) ? s.shape : undefined
  return { tool, color, size, shape }
}
