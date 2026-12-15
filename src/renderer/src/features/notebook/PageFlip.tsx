import { useLayoutEffect, useRef } from 'react'
import type { Page } from '@shared/types'
import { faceCanvas } from './faces'

export interface FlipState {
  id: number
  /** `turn`: la hoja gira sobre el lomo (dos hojas). `slide`: la hoja se desliza (una hoja). */
  kind: 'turn' | 'slide'
  dir: 'forward' | 'back'
  /** Lo que se veía antes: hojas izquierda y derecha (`null` = interior de la tapa). */
  from: { left: Page | null; right: Page | null }
  /** En `slide`, qué mitad del spread se ve ahora. */
  side?: 'left' | 'right'
  /** Resolución de las caras (px por mm), la de la pantalla al empezar. */
  res: number
}

interface Props {
  flip: FlipState
  coverColor: string
  /** Hojas del spread nuevo (ya dibujado debajo). */
  to: { left: Page | null; right: Page | null }
  onDone: () => void
}

const TURN_MS = 620
const SLIDE_MS = 280
const FADE_MS = 140

/**
 * Animación del paso de hoja, por encima del spread nuevo.
 *  - Giro: hacia adelante gira la hoja derecha y su dorso es la nueva izquierda;
 *    hacia atrás, al revés. Del otro lado queda la hoja vieja hasta que la tapa la que gira.
 *  - Deslizar: la hoja vieja se va hacia un costado y deja ver la nueva.
 * Las caras son las mismas imágenes que dibuja la vista: al terminar no salta nada.
 */
export function PageFlip({ flip, coverColor, to, onDone }: Props) {
  const res = flip.res
  const leafRef = useRef<HTMLDivElement>(null)
  const shadeRef = useRef<HTMLDivElement>(null)
  const slideRef = useRef<HTMLDivElement>(null)
  const layerRef = useRef<HTMLDivElement>(null)
  const forward = flip.dir === 'forward'
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  useLayoutEffect(() => {
    const easing = 'cubic-bezier(0.42, 0.05, 0.3, 1)'
    let anim: Animation
    if (flip.kind === 'slide') {
      const dx = forward ? '-18%' : '18%'
      anim = slideRef.current!.animate(
        [
          { transform: 'translateX(0)', opacity: 1 },
          { transform: `translateX(${dx})`, opacity: 0 }
        ],
        { duration: SLIDE_MS, easing: 'cubic-bezier(0.3, 0, 0.2, 1)', fill: 'forwards' }
      )
    } else {
      const end = forward ? -180 : 180
      anim = leafRef.current!.animate(
        [
          { transform: 'rotateY(0deg)' },
          { transform: `rotateY(${end * 0.5}deg)`, offset: 0.5 },
          { transform: `rotateY(${end}deg)` }
        ],
        { duration: TURN_MS, easing, fill: 'forwards' }
      )
      // La hoja se oscurece al levantarse y se aclara al apoyarse.
      shadeRef.current!.animate([{ opacity: 0 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], {
        duration: TURN_MS,
        easing
      })
    }
    let fade: Animation | null = null
    anim.onfinish = () => {
      if (flip.kind === 'slide') return onDoneRef.current()
      // La hoja girada en 3D nunca cae en los mismos píxeles exactos que la hoja real:
      // en vez de sacarla de golpe, se funde sobre la real (casi idéntica) y no se nota el cambio.
      fade = layerRef.current!.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: FADE_MS,
        easing: 'ease-out',
        fill: 'forwards'
      })
      fade.onfinish = () => onDoneRef.current()
    }
    return () => {
      anim.cancel()
      fade?.cancel()
    }
  }, [flip.id, flip.kind, forward])

  if (flip.kind === 'slide') {
    const side = flip.side ?? 'left'
    // La hoja que se veía (la que se va), puesta sobre la mitad visible.
    const leaving = forward
      ? side === 'right'
        ? flip.from.left
        : flip.from.right
      : side === 'left'
        ? flip.from.right
        : flip.from.left
    return (
      <div className="flip-layer" onPointerDown={(e) => e.stopPropagation()}>
        <div className={`flip-still ${side} slide`} ref={slideRef}>
          <FaceView page={leaving} coverColor={coverColor} res={res} />
        </div>
      </div>
    )
  }

  const still = forward ? flip.from.left : flip.from.right
  const front = forward ? flip.from.right : flip.from.left
  const back = forward ? to.left : to.right

  return (
    <div className="flip-layer" ref={layerRef} onPointerDown={(e) => e.stopPropagation()}>
      <div className={`flip-still ${forward ? 'left' : 'right'}`}>
        <FaceView page={still} coverColor={coverColor} res={res} />
      </div>
      <div className={`flip-leaf ${forward ? 'right' : 'left'}`} ref={leafRef}>
        <div className="flip-face front">
          <FaceView page={front} coverColor={coverColor} res={res} />
        </div>
        <div className="flip-face back">
          <FaceView page={back} coverColor={coverColor} res={res} />
        </div>
        <div className="flip-shade" ref={shadeRef} />
      </div>
      {/* El pliegue del lomo sigue a la vista durante el giro, como en la hoja real. */}
      <div className="flip-spine" />
    </div>
  )
}

function FaceView({ page, coverColor, res }: { page: Page | null; coverColor: string; res: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  // Antes de pintar el cuadro: la cara aparece ya dibujada, nunca en blanco.
  useLayoutEffect(() => {
    if (!page || !ref.current) return
    const src = faceCanvas(page, res)
    const c = ref.current
    c.width = src.width
    c.height = src.height
    c.getContext('2d')!.drawImage(src, 0, 0)
  }, [page, res])
  if (!page) return <div className="inner-cover" style={{ background: coverColor }} />
  return <canvas className="flip-canvas" ref={ref} />
}
