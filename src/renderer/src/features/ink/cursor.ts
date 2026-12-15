import { useCallback, useEffect, type RefObject } from 'react'
import { currentToolState, useTools } from '../../store/tools'
import { usePen } from '../../store/pen'

/**
 * El puntero sobre la hoja. Con la goma siempre es un círculo del tamaño real que borra;
 * con las herramientas de tinta, una cruceta o (si se eligió) un círculo del tamaño de la punta.
 *
 * `cursorRef` es un div absoluto dentro de `hostRef`; `getScale` da los px por mm de la vista.
 * Devuelve si el círculo se ve (entonces el puntero del sistema se esconde) y `update`,
 * para llamar cuando cambia el zoom.
 */
export function useInkCursor(
  hostRef: RefObject<HTMLElement | null>,
  cursorRef: RefObject<HTMLDivElement | null>,
  getScale: () => number
): { shown: boolean; ring: boolean; update: () => void } {
  const mode = useTools((s) => s.mode)
  const tool = useTools((s) => s.tool)
  const sizeIndex = useTools((s) => s.sizeIndex)
  const style = usePen((s) => s.cursor)
  const erasing = mode === 'ink' && tool === 'eraser'
  // Con el texto, el puntero de texto del sistema (el círculo no dice nada ahí).
  const shown = erasing || (mode !== 'hand' && style === 'circle' && !(mode === 'ink' && tool === 'text'))

  const update = useCallback(() => {
    const el = cursorRef.current
    if (!el) return
    const { size } = currentToolState()
    // Una punta fina se vería como un punto perdido: el círculo tiene un mínimo.
    el.style.width = el.style.height = `${Math.max(6, size * getScale())}px`
  }, [cursorRef, getScale])

  useEffect(update, [update, mode, tool, sizeIndex])

  useEffect(() => {
    const host = hostRef.current
    const el = cursorRef.current
    if (!host || !el) return
    const move = (e: PointerEvent) => {
      const r = host.getBoundingClientRect()
      el.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top}px)`
      el.style.opacity = '1'
    }
    const leave = () => (el.style.opacity = '0')
    host.addEventListener('pointermove', move)
    host.addEventListener('pointerleave', leave)
    return () => {
      host.removeEventListener('pointermove', move)
      host.removeEventListener('pointerleave', leave)
    }
  }, [hostRef, cursorRef])

  return { shown, ring: !erasing, update }
}
