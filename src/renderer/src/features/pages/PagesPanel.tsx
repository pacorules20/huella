import { memo, useEffect, useRef, type RefObject } from 'react'
import { A4, type Notebook, type Page } from '@shared/types'
import { preloadStickers, renderPage } from '../ink/render'
import { useThumbRevs } from './thumbs'

interface Props {
  notebook: Notebook
  spread: number
  /** Hoja (o lado) que se ve ahora, para marcarla. */
  view: 'both' | 'left' | 'right'
  getPage: (id: string) => Promise<Page>
  /** Ir a la hoja de este índice. */
  onOpen: (index: number) => void
}

/** Sidebar derecha: miniaturas de todas las hojas, de a dos como en la libreta. */
export function PagesPanel({ notebook, spread, view, getPage, onOpen }: Props) {
  const listRef = useRef<HTMLDivElement>(null)
  const total = notebook.pages.length
  const rows = Math.ceil(total / 2) + 1

  // Mantener a la vista el spread actual.
  useEffect(() => {
    const row = listRef.current?.querySelector<HTMLElement>(`[data-row="${spread}"]`)
    row?.scrollIntoView({ block: 'nearest' })
  }, [spread])

  return (
    <aside className="pages-panel">
      <div className="pages-panel-header">
        <span>Hojas</span>
        <span className="pages-count">{total}</span>
      </div>
      <div className="pages-list" ref={listRef}>
        {Array.from({ length: rows }, (_, k) => {
          const li = 2 * k - 1
          const ri = 2 * k
          const current = k === spread
          return (
            <div key={k} data-row={k} className={`thumb-row ${current ? 'current' : ''}`}>
              <div className="thumb-pair">
                {[li, ri].map((i) => {
                  const id = i >= 0 && i < total ? notebook.pages[i] : undefined
                  const side = i === li ? 'left' : 'right'
                  const active = current && (view === 'both' || view === side)
                  if (!id) return <div key={side} className={`thumb cover-side ${side}`} style={{ background: notebook.cover.color }} />
                  return (
                    <button
                      key={side}
                      className={`thumb ${side} ${active ? 'active' : ''}`}
                      title={`Hoja ${i + 1}`}
                      onClick={() => onOpen(i)}
                    >
                      <Thumb id={id} getPage={getPage} root={listRef} />
                    </button>
                  )
                })}
              </div>
              {/* Debajo de la hoja, como en la libreta: se leen igual sobre papel oscuro. */}
              <div className="thumb-numbers">
                {[li, ri].map((i) => (
                  <span key={i}>{i >= 0 && i < total ? i + 1 : ''}</span>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </aside>
  )
}

/** Miniaturas ya dibujadas, por hoja: al reabrir el panel no se redibujan. */
const cache = new Map<string, { rev: number; canvas: HTMLCanvasElement }>()

const Thumb = memo(function Thumb({
  id,
  getPage,
  root
}: {
  id: string
  getPage: (id: string) => Promise<Page>
  root: RefObject<HTMLDivElement | null>
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const rev = useThumbRevs((s) => s.revs[id] ?? 0)

  useEffect(() => {
    const canvas = ref.current!
    let cancelled = false
    let timer = 0
    const show = (src: HTMLCanvasElement) => {
      canvas.width = src.width
      canvas.height = src.height
      canvas.getContext('2d')!.drawImage(src, 0, 0)
    }
    const cached = cache.get(id)
    if (cached) show(cached.canvas)
    if (cached?.rev === rev) return

    // Solo se dibuja cuando está a la vista; tras un trazo, se espera a que la mano pare.
    const draw = () => {
      timer = window.setTimeout(async () => {
        const page = await getPage(id)
        await preloadStickers([page])
        if (cancelled) return
        const w = canvas.clientWidth || 80
        const c = renderPage(page, (w * (window.devicePixelRatio || 1)) / A4.w)
        cache.set(id, { rev, canvas: c })
        show(c)
      }, cached ? 400 : 0)
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect()
          draw()
        }
      },
      { root: root.current, rootMargin: '200px' }
    )
    io.observe(canvas)
    return () => {
      cancelled = true
      io.disconnect()
      clearTimeout(timer)
    }
  }, [id, rev, getPage, root])

  return <canvas className="thumb-canvas" ref={ref} />
})
