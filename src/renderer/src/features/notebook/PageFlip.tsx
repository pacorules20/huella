import { useEffect, useLayoutEffect, useRef } from 'react'
import type { Page } from '@shared/types'
import { PageTemplate } from '../templates/PageTemplate'

/** Lo que se ve en una cara de hoja: una hoja con su tinta, o el interior de la tapa. */
export interface Face {
  page: Page | null
  ink: HTMLCanvasElement | null
}

export interface FlipState {
  id: number
  dir: 'forward' | 'back'
  /** El spread de antes de pasar la hoja. */
  from: { left: Face; right: Face }
}

interface Props {
  flip: FlipState
  coverColor: string
  /** Páginas del spread nuevo (ya montado debajo). */
  to: { left: Page | null; right: Page | null }
  /** Tinta del spread nuevo; se pide un frame después de montarlo, cuando ya está pintada. */
  getInk: () => [HTMLCanvasElement, HTMLCanvasElement] | null
  onDone: () => void
}

const DURATION = 620

/**
 * Hoja que gira sobre el lomo, por encima del spread nuevo.
 *  - Hacia adelante: gira la hoja derecha; su dorso es la nueva hoja izquierda.
 *  - Hacia atrás: gira la hoja izquierda; su dorso es la nueva hoja derecha.
 * Del otro lado queda fija la hoja vieja hasta que la que gira la tapa.
 */
export function PageFlip({ flip, coverColor, to, getInk, onDone }: Props) {
  const leafRef = useRef<HTMLDivElement>(null)
  const shadeRef = useRef<HTMLDivElement>(null)
  const forward = flip.dir === 'forward'
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone
  const backInk = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const leaf = leafRef.current!
    const shade = shadeRef.current!
    const easing = 'cubic-bezier(0.42, 0.05, 0.3, 1)'
    const end = forward ? -180 : 180
    const anim = leaf.animate(
      [
        { transform: 'rotateY(0deg)' },
        { transform: `rotateY(${end * 0.5}deg)`, offset: 0.5 },
        { transform: `rotateY(${end}deg)` }
      ],
      { duration: DURATION, easing, fill: 'forwards' }
    )
    // La hoja se oscurece al levantarse y se aclara al apoyarse.
    shade.animate([{ opacity: 0 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { duration: DURATION, easing })
    anim.onfinish = () => onDoneRef.current()
    return () => anim.cancel()
  }, [flip.id, forward])

  // El dorso solo se ve pasada la mitad del giro: hay tiempo de sobra para copiar la tinta nueva.
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const halves = getInk()
      const host = backInk.current
      if (!halves || !host) return
      host.replaceChildren(halves[forward ? 0 : 1])
    })
    return () => cancelAnimationFrame(raf)
  }, [flip.id, forward, getInk])

  const still = forward ? flip.from.left : flip.from.right
  const front = forward ? flip.from.right : flip.from.left
  const backPage = forward ? to.left : to.right

  return (
    <div className="flip-layer" onPointerDown={(e) => e.stopPropagation()}>
      <div className={`flip-still ${forward ? 'left' : 'right'}`}>
        <FaceView face={still} coverColor={coverColor} />
      </div>
      <div className={`flip-leaf ${forward ? 'right' : 'left'}`} ref={leafRef}>
        <div className="flip-face front">
          <FaceView face={front} coverColor={coverColor} />
        </div>
        <div className="flip-face back">
          {backPage ? (
            <>
              <PageTemplate template={backPage.template} paperColor={backPage.paperColor} />
              <div className="flip-ink" ref={backInk} />
            </>
          ) : (
            <div className="inner-cover" style={{ background: coverColor }} />
          )}
        </div>
        <div className="flip-shade" ref={shadeRef} />
      </div>
    </div>
  )
}

function FaceView({ face, coverColor }: { face: Face; coverColor: string }) {
  const inkRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (face.ink && inkRef.current) inkRef.current.replaceChildren(face.ink)
  }, [face.ink])
  if (!face.page) return <div className="inner-cover" style={{ background: coverColor }} />
  return (
    <>
      <PageTemplate template={face.page.template} paperColor={face.page.paperColor} />
      <div className="flip-ink" ref={inkRef} />
    </>
  )
}
