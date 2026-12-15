import { useLayoutEffect, useRef } from 'react'
import { A4, type Notebook, type Page } from '@shared/types'
import type { SavedCamera } from '../../store/camera'
import type { SpreadView } from '../../store/vault'
import type { Camera } from '../ink/InkEngine'
import { CoverFace, InkOverlay } from './Cover'
import { faceCanvas } from './faces'
import { spreadCamera } from './Spread'

/**
 * Abrir y cerrar la libreta: la tapa gira sobre el lomo como una tapa de verdad.
 *  - `open`: la tapa cerrada se levanta y cae a la izquierda; debajo aparece la hoja 1, y
 *    la libreta se corre hasta donde va a quedar el spread.
 *  - `close`: lo mismo al revés, desde el spread que se veía.
 *  - `closeBack`: desde la contratapa, se cierra la contratapa sobre las hojas.
 */
export type CoverMotion = {
  id: number
  kind: 'open' | 'close' | 'closeBack'
  under: Page | null
  view: SpreadView
  cam: SavedCamera
  /** Lo escrito en la tapa por fuera, en el interior de la tapa y en la contratapa. */
  front: Page | null
  inside: Page | null
  back: Page | null
}

interface Props {
  motion: CoverMotion
  notebook: Notebook
  /** Resolución de la cara de la hoja de abajo (px por mm). */
  res: number
  /** Terminó el giro (al abrir: ya se puede mostrar el spread). */
  onLanded: () => void
  /** Terminó todo: la capa ya se fundió con lo que hay debajo. */
  onDone: () => void
}

const TURN_MS = 820
const FADE_MS = 160
const EASE = 'cubic-bezier(0.45, 0.05, 0.25, 1)'

const css = (c: Camera) => `translate(${c.tx}px, ${c.ty}px) rotate(${c.r}rad) scale(${c.s})`

export function CoverMotionLayer({ motion, notebook, res, onLanded, onDone }: Props) {
  const layerRef = useRef<HTMLDivElement>(null)
  const bookRef = useRef<HTMLDivElement>(null)
  const leafRef = useRef<HTMLDivElement>(null)
  const shadeRef = useRef<HTMLDivElement>(null)
  const underRef = useRef<HTMLCanvasElement>(null)
  const cb = useRef({ onLanded, onDone })
  cb.current = { onLanded, onDone }

  useLayoutEffect(() => {
    const layer = layerRef.current!
    const stage = layer.parentElement!
    const sr = stage.getBoundingClientRect()
    // La tapa cerrada: el botón de la tapa si está montado; si no, donde lo pondría el CSS.
    const coverEl = stage.querySelector('.cover')
    const cr = coverEl?.getBoundingClientRect()
    const k = (cr?.width ?? 300) / A4.w
    const coverX = cr ? cr.left - sr.left : sr.width / 2 - (A4.w * k) / 2
    const coverY = cr ? cr.top - sr.top : sr.height / 2 - (A4.h * k) / 2

    const spread = spreadCamera(motion.cam, motion.view, sr.width, sr.height)
    // Cerrada por delante, la tapa ocupa la mitad derecha del spread; por detrás, la izquierda.
    const closed: Camera = {
      s: k,
      r: 0,
      tx: motion.kind === 'closeBack' ? coverX : coverX - A4.w * k,
      ty: coverY
    }
    const opening = motion.kind === 'open'
    const [bookFrom, bookTo] = opening ? [closed, spread] : [spread, closed]
    // La tapa delantera gira de 0 (cerrada) a -180 (abierta); la contratapa de 0 (abierta) a -180 (cerrada).
    const [leafFrom, leafTo] = motion.kind === 'close' ? [-180, 0] : [0, -180]

    const opts = { duration: TURN_MS, easing: EASE, fill: 'forwards' as const }
    const book = bookRef.current!.animate([{ transform: css(bookFrom) }, { transform: css(bookTo) }], opts)
    const leaf = leafRef.current!.animate(
      [{ transform: `rotateY(${leafFrom}deg)` }, { transform: `rotateY(${leafTo}deg)` }],
      opts
    )
    shadeRef.current!.animate([{ opacity: 0 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], {
      duration: TURN_MS,
      easing: EASE
    })
    let fade: Animation | null = null
    let raf = 0
    leaf.onfinish = () => {
      cb.current.onLanded()
      // Unos cuadros para que lo de abajo ya esté pintado antes de fundirse: el spread
      // recién montado arma su motor y dibuja en el cuadro siguiente.
      let frames = 3
      const wait = () => {
        if (--frames > 0) {
          raf = requestAnimationFrame(wait)
          return
        }
        fade = layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_MS, easing: 'ease-out', fill: 'forwards' })
        fade.onfinish = () => cb.current.onDone()
      }
      raf = requestAnimationFrame(wait)
    }
    return () => {
      book.cancel()
      leaf.cancel()
      fade?.cancel()
      cancelAnimationFrame(raf)
    }
  }, [motion])

  useLayoutEffect(() => {
    const c = underRef.current
    if (!c || !motion.under) return
    const src = faceCanvas(motion.under, res)
    c.width = src.width
    c.height = src.height
    c.getContext('2d')!.drawImage(src, 0, 0)
  }, [motion, res])

  const back = motion.kind === 'closeBack'
  // El interior que gira: el de la tapa, o la contratapa al cerrarla desde atrás.
  const innerInk = back ? motion.back : motion.inside
  const inner = (
    <div className="inner-cover" style={{ background: notebook.cover.color }}>
      {innerInk && <InkOverlay page={innerInk} res={res} />}
    </div>
  )
  return (
    <div className="cover-motion" ref={layerRef} onPointerDown={(e) => e.stopPropagation()}>
      <div className="cover-book" ref={bookRef}>
        {/* La hoja que queda quieta: la 1 (a la derecha) o la última de la izquierda. */}
        <div className={`cm-half ${back ? 'left' : 'right'}`}>
          {motion.under ? <canvas className="flip-canvas" ref={underRef} /> : inner}
        </div>
        <div className="cm-leaf" ref={leafRef}>
          <div className="cm-face front">{back ? inner : <CoverFace notebook={notebook} ink={motion.front} res={res} />}</div>
          <div className="cm-face back">{back ? <CoverFace notebook={notebook} back /> : inner}</div>
          <div className="cm-shade" ref={shadeRef} />
        </div>
      </div>
    </div>
  )
}
