import { create } from 'zustand'

/**
 * Versión de cada hoja para las miniaturas: el motor modifica las hojas en el lugar,
 * así que cada cambio sube el número y solo esa miniatura se vuelve a dibujar.
 */
export const useThumbRevs = create<{ revs: Record<string, number> }>(() => ({ revs: {} }))

export function bumpThumb(pageId: string): void {
  useThumbRevs.setState((s) => ({ revs: { ...s.revs, [pageId]: (s.revs[pageId] ?? 0) + 1 } }))
}
