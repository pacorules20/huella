import { create } from 'zustand'

/** Zoom relativo a "la vista entra justo en la ventana" (1). */
export const ZOOM_MIN = 0.25
export const ZOOM_MAX = 5

/** Cámara guardada de una pestaña: zoom relativo, el punto del spread (en mm) que queda en el centro y el giro. */
export interface SavedCamera {
  zoom: number
  cx: number
  cy: number
  /** Giro de la vista en radianes (como inclinar el papel sobre la mesa). */
  rot: number
}

/**
 * Cámaras por pestaña, fuera de React: la cámara cambia en cada cuadro de un gesto
 * y no tiene que re-renderizar nada. Así el zoom se mantiene al pasar de hoja,
 * al ir a la tapa y volver, y al cambiar de pestaña.
 */
const saved = new Map<string, SavedCamera>()

export const cameraMemory = {
  get: (tabId: string) => saved.get(tabId) ?? null,
  set: (tabId: string, c: SavedCamera) => void saved.set(tabId, c),
  delete: (tabId: string) => void saved.delete(tabId)
}

/** Solo para los controles: se actualiza cuando cambia el número que se muestra (zoom y giro en grados). */
export const useZoomLabel = create<{ zoom: number; deg: number }>(() => ({ zoom: 1, deg: 0 }))
