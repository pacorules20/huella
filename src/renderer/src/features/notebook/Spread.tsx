import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { A4, type Page } from '@shared/types'
import { InkEngine, type PageSlot } from '../ink/InkEngine'
import { PageTemplate } from '../templates/PageTemplate'
import { currentToolState, SIZES, useTools } from '../../store/tools'
import { PageFlip, type FlipState } from './PageFlip'

export interface SpreadSide {
  page: Page | null
  /** Lo que se ve cuando no hay hoja de ese lado (interior de la tapa). */
  placeholder?: ReactNode
  footer?: ReactNode
}

interface Props {
  left: SpreadSide
  right: SpreadSide
  onPageChange: (page: Page) => void
  onEngine: (engine: InkEngine | null) => void
  coverColor: string
  /** Paso de hoja en curso, si lo hay. */
  flip: FlipState | null
  onFlipDone: () => void
}

const SPREAD_W = A4.w * 2
const PADDING = 40
/** Espacio abajo para la barra de herramientas y la fila de pies de página. */
const BOTTOM_SPACE = 64 + 30

/** Dos hojas A4 pegadas por el lomo, ajustadas a la ventana. */
export function Spread({ left, right, onPageChange, onEngine, coverColor, flip, onFlipDone }: Props) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const surfaceRef = useRef<HTMLDivElement>(null)
  const inkRef = useRef<HTMLCanvasElement>(null)
  const liveRef = useRef<HTMLCanvasElement>(null)
  const cursorRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const tool = useTools((s) => s.tool)
  const eraserIndex = useTools((s) => s.sizeIndex.eraser)
  const engineRef = useRef<InkEngine | null>(null)
  const getInk = useCallback(() => engineRef.current?.snapshotHalves() ?? null, [])
  const onPageChangeRef = useRef(onPageChange)
  onPageChangeRef.current = onPageChange

  const leftPage = left.page
  const rightPage = right.page

  useEffect(() => {
    const slots: PageSlot[] = []
    if (leftPage) slots.push({ page: leftPage, x: 0 })
    if (rightPage) slots.push({ page: rightPage, x: A4.w })

    const engine = new InkEngine(surfaceRef.current!, inkRef.current!, liveRef.current!, slots, currentToolState, (page) => {
      useTools.getState().setCanUndo(engine.canUndo)
      onPageChangeRef.current(page)
    })
    const detach = engine.attach()
    useTools.getState().setCanUndo(false)
    engineRef.current = engine
    onEngine(engine)

    const viewport = viewportRef.current!
    const fit = () => {
      const w = viewport.clientWidth - PADDING * 2
      const h = viewport.clientHeight - PADDING * 2 - BOTTOM_SPACE
      const cssW = Math.max(200, Math.floor(Math.min(w, (h * SPREAD_W) / A4.h)))
      setWidth(cssW)
      engine.resize(cssW)
    }
    const ro = new ResizeObserver(fit)
    ro.observe(viewport)
    fit()

    return () => {
      ro.disconnect()
      detach()
      engineRef.current = null
      onEngine(null)
    }
  }, [leftPage, rightPage, onEngine])

  // Círculo que muestra el tamaño real de la goma.
  useEffect(() => {
    const surface = surfaceRef.current!
    const cursor = cursorRef.current!
    const move = (e: PointerEvent) => {
      const r = surface.getBoundingClientRect()
      cursor.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top}px)`
      cursor.style.opacity = '1'
    }
    const leave = () => (cursor.style.opacity = '0')
    surface.addEventListener('pointermove', move)
    surface.addEventListener('pointerleave', leave)
    return () => {
      surface.removeEventListener('pointermove', move)
      surface.removeEventListener('pointerleave', leave)
    }
  }, [])

  const scale = width / SPREAD_W
  const eraserPx = SIZES.eraser[eraserIndex] * scale

  return (
    <div className="viewport" ref={viewportRef}>
      <div className="spread-column" style={{ width }}>
        <div className={`spread tool-${tool}`} ref={surfaceRef} style={{ width, height: A4.h * scale }}>
          <Side side={left} className="page-left" />
          <Side side={right} className="page-right" />
          <canvas className="ink-layer" ref={inkRef} />
          <canvas className="ink-layer live" ref={liveRef} />
          {flip && (
            <PageFlip
              key={flip.id}
              flip={flip}
              coverColor={coverColor}
              to={{ left: leftPage, right: rightPage }}
              getInk={getInk}
              onDone={onFlipDone}
            />
          )}
          <div className="spine" />
          <div
            className="eraser-cursor"
            ref={cursorRef}
            style={{ width: eraserPx, height: eraserPx, display: tool === 'eraser' ? 'block' : 'none' }}
          />
        </div>
        <div className="page-footers">
          <div>{left.footer}</div>
          <div>{right.footer}</div>
        </div>
      </div>
    </div>
  )
}

function Side({ side, className }: { side: SpreadSide; className: string }) {
  return (
    <div className={`page ${className}`}>
      {side.page ? <PageTemplate template={side.page.template} paperColor={side.page.paperColor} /> : side.placeholder}
    </div>
  )
}
