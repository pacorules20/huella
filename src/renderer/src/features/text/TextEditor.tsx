import { useLayoutEffect, useRef } from 'react'
import type { Mm } from '@shared/types'
import { toScreen, type Camera } from '../ink/InkEngine'
import { TEXT_FONT, TEXT_LINE_HEIGHT } from '../ink/text'

export interface TextDraft {
  /** Esquina de arriba a la izquierda, en mm del spread. */
  x: Mm
  y: Mm
  size: Mm
  color: string
}

interface Props {
  draft: TextDraft
  getCamera: () => Camera
  subscribe: (cb: () => void) => () => void
  /** Lo escrito hasta ahora (se lee al terminar). */
  onInput: (text: string) => void
  /** Terminar: Esc, Ctrl+Enter o clic afuera. */
  onDone: () => void
}

/**
 * Cuadro para escribir con el teclado sobre la hoja, con la letra, el tamaño y el color con
 * los que va a quedar. Sigue a la cámara (zoom y giro). Enter hace un renglón nuevo.
 */
export function TextEditor({ draft, getCamera, subscribe, onInput, onDone }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    const el = ref.current!
    const place = () => {
      const cam = getCamera()
      const p = toScreen(cam, draft.x, draft.y)
      el.style.transform = `translate(${p.x}px, ${p.y}px) rotate(${cam.r}rad)`
      el.style.fontSize = `${draft.size * cam.s}px`
    }
    place()
    el.focus()
    return subscribe(place)
  }, [draft, getCamera, subscribe])

  return (
    <textarea
      ref={ref}
      className="text-editor"
      rows={1}
      spellCheck={false}
      placeholder="Escribí…"
      style={{ color: draft.color, fontFamily: TEXT_FONT, lineHeight: TEXT_LINE_HEIGHT }}
      onInput={(e) => onInput(e.currentTarget.value)}
      onBlur={onDone}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
          e.preventDefault()
          onDone()
        }
      }}
    />
  )
}
