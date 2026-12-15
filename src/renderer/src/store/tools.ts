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
  highlighter: [4, 6, 9],
  eraser: [4, 10]
}

export const TOOL_LABELS: Record<Tool, string> = {
  pen: 'Lapicera',
  pencil: 'Lápiz',
  highlighter: 'Resaltador',
  eraser: 'Goma'
}

interface ToolsStore {
  tool: Tool
  inkColor: string
  highlighterColor: string
  sizeIndex: Record<Tool, number>
  canUndo: boolean
  setTool: (t: Tool) => void
  setColor: (c: string) => void
  setSize: (i: number) => void
  setCanUndo: (v: boolean) => void
}

export const useTools = create<ToolsStore>((set, get) => ({
  tool: 'pen',
  inkColor: INK_COLORS[0].value,
  highlighterColor: HIGHLIGHTER_COLORS[0].value,
  sizeIndex: { pen: 1, pencil: 1, highlighter: 1, eraser: 0 },
  canUndo: false,
  setTool: (tool) => set({ tool }),
  setColor: (color) => {
    const { tool } = get()
    if (tool === 'highlighter') set({ highlighterColor: color })
    // Elegir un color con la goma en la mano vuelve a la lapicera.
    else set({ inkColor: color, tool: tool === 'eraser' ? 'pen' : tool })
  },
  setSize: (i) => {
    const { tool, sizeIndex } = get()
    if (i >= 0 && i < SIZES[tool].length) set({ sizeIndex: { ...sizeIndex, [tool]: i } })
  },
  setCanUndo: (canUndo) => set({ canUndo })
}))

export function colorsFor(tool: Tool) {
  return tool === 'highlighter' ? HIGHLIGHTER_COLORS : INK_COLORS
}

export function currentToolState(): ToolState {
  const s = useTools.getState()
  const size = SIZES[s.tool][s.sizeIndex[s.tool]]
  const color = s.tool === 'highlighter' ? s.highlighterColor : s.tool === 'eraser' ? '#000' : s.inkColor
  return { tool: s.tool, color, size }
}
