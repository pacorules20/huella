import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import {
  BookX,
  ChevronLeft,
  ChevronRight,
  CopyPlus,
  Download,
  FileImage,
  FileText,
  LayoutGrid,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2
} from 'lucide-react'
import { COVER_PAGE_IDS, COVER_PAGES, type Notebook, type Page, type TemplateRef } from '@shared/types'
import { api, errorMessage } from '../../api'
import { askConfirm, askTemplate, notify, openMenu, type MenuItem } from '../../store/ui'
import { useTemplates } from '../../store/templates'
import { DEFAULT_INK, useTools } from '../../store/tools'
import { shortcutHint, useCommandHandlers, useHints } from '../../store/commands'
import { useVault, vaultState, type SpreadView, type Tab } from '../../store/vault'
import { refreshTree } from '../../store/actions'
import type { InkEngine } from '../ink/InkEngine'
import { isDarkPaper, PAPER_COLORS, paperName, startingRef, TEMPLATES, templateName } from '../templates/templates'
import { customOptions } from '@shared/customTemplate'
import { Toolbar } from '../toolbar/Toolbar'
import { toggleRuler } from '../ruler/rulerState'
import { CoverStage } from './Cover'
import { CoverMotionLayer, type CoverMotion } from './CoverMotion'
import { cameraMemory } from '../../store/camera'
import { flushSaves, schedulePageSave } from './saver'
import type { FlipState } from './PageFlip'
import { faceRes, prewarmFaces } from './faces'
import { defaultCamera, Spread } from './Spread'
import { PagesPanel } from '../pages/PagesPanel'
import { bumpThumb } from '../pages/thumbs'
import { exportPdf, exportPng, type Side } from '../export/export'

/**
 * Paginación tipo libro:
 *   spread -1 → tapa cerrada
 *   spread  0 → [interior de tapa | hoja 1]
 *   spread  k → [hoja 2k | hoja 2k+1]   (índices 2k-1 y 2k)
 */
const leftIndex = (k: number) => 2 * k - 1
const rightIndex = (k: number) => 2 * k
const spreadOf = (pageIndex: number) => Math.floor((pageIndex + 1) / 2)
/** El último spread siempre deja ver la contratapa, donde está "Agregar hoja". */
const lastSpreadFor = (total: number) => Math.ceil(total / 2)

export function NotebookView({ tab }: { tab: Tab }) {
  const [notebook, setNotebook] = useState<Notebook | null>(null)
  const pages = useRef(new Map<string, Page>())
  const [, rerender] = useReducer((x: number) => x + 1, 0)
  const engine = useRef<InkEngine | null>(null)
  const [flip, setFlip] = useState<FlipState | null>(null)
  const flipId = useRef(0)
  const [coverMotion, setCoverMotion] = useState<CoverMotion | null>(null)
  /** La tapa ya terminó de girar: lo de abajo (tapa o spread) se muestra antes de que la capa se funda. */
  const [coverLanded, setCoverLanded] = useState(false)
  const motionId = useRef(0)
  const pathRef = useRef(tab.path)
  pathRef.current = tab.path

  const spread = tab.spread
  const pagesOpen = useVault((s) => s.pagesOpen)
  const total = notebook?.pages.length ?? 0
  const lastSpread = lastSpreadFor(total)

  // ── Carga ──────────────────────────────────────────

  useEffect(() => {
    let cancelled = false
    api.notebook
      .load(tab.path)
      .then((nb) => !cancelled && setNotebook(nb))
      .catch((e) => notify(`No se pudo abrir la libreta: ${errorMessage(e)}`, 'error'))
    return () => {
      cancelled = true
      void flushSaves()
    }
    // Solo al abrir la pestaña: un renombrado cambia la ruta pero no la libreta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab.id])

  /** Una hoja, leída una sola vez: la vista, las miniaturas y la exportación comparten el mismo objeto. */
  const loading = useRef(new Map<string, Promise<Page>>())
  const notebookRef = useRef(notebook)
  notebookRef.current = notebook
  const getPage = useCallback((id: string): Promise<Page> => {
    const ready = pages.current.get(id)
    if (ready) return Promise.resolve(ready)
    let p = loading.current.get(id)
    if (!p) {
      p = api.notebook.loadPage(pathRef.current, id).then((stored) => {
        loading.current.delete(id)
        const existing = pages.current.get(id)
        if (existing) return existing
        const nb = notebookRef.current!
        const page = stored ?? blankPage(id, nb)
        // Las caras de la tapa: lisas y del color de la tapa (aunque el archivo diga otra cosa).
        if (COVER_PAGE_IDS.includes(id)) {
          page.template = { id: 'blank' }
          page.paperColor = nb.cover.color
        }
        pages.current.set(id, page)
        return page
      })
      p.catch(() => loading.current.delete(id))
      loading.current.set(id, p)
    }
    return p
  }, [])

  // Lo escrito en la tapa, el interior de la tapa y la contratapa: se lee al abrir la libreta.
  const loaded = !!notebook
  useEffect(() => {
    if (!loaded) return
    let cancelled = false
    Promise.all(COVER_PAGE_IDS.map(getPage))
      .then(() => !cancelled && rerender())
      .catch((e) => notify(`No se pudo leer la tapa: ${errorMessage(e)}`, 'error'))
    return () => {
      cancelled = true
    }
  }, [loaded, getPage])

  /**
   * Qué hay de cada lado del spread `k`: una hoja, el interior de la tapa (a la izquierda
   * de la hoja 1) o la contratapa (después de la última). Las caras de la tapa también se escriben.
   */
  const sideIds = (k: number): { left?: string; right?: string } => {
    if (!notebook) return {}
    return {
      left: notebook.pages[leftIndex(k)] ?? (k === 0 ? COVER_PAGES.inside : undefined),
      right: notebook.pages[rightIndex(k)] ?? COVER_PAGES.back
    }
  }

  /** Resolución de las caras de la animación: la de la pantalla ahora. */
  const currentFaceRes = () => faceRes((engine.current?.camera.s ?? 3) * (window.devicePixelRatio || 1))

  // Hojas cercanas leídas de antemano (dos spreads para cada lado), y las vecinas ya
  // dibujadas para la animación: pasar de hoja no espera ni al disco ni al dibujo.
  useEffect(() => {
    if (!notebook || spread < 0) return
    const ids = (radius: number) =>
      Array.from({ length: radius * 2 + 1 }, (_, i) => spread - radius + i)
        .flatMap((k) => [leftIndex(k), rightIndex(k)])
        .map((i) => notebook.pages[i])
        .filter((id): id is string => !!id)
    let cancelled = false
    Promise.all(ids(2).map(getPage))
      .then(() => {
        if (cancelled) return
        rerender()
        const near = ids(1).map((id) => pages.current.get(id)!)
        prewarmFaces(near, currentFaceRes())
      })
      .catch((e) => notify(`No se pudo leer una hoja: ${errorMessage(e)}`, 'error'))
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notebook, spread, getPage])

  // ── Navegación ─────────────────────────────────────

  /** Cada navegación nueva cancela la anterior si todavía esperaba hojas del disco. */
  const navToken = useRef(0)

  /**
   * Ir a un spread (y, si se pasa, cambiar la vista a la vez). Si las hojas de destino
   * no están leídas, se espera sin tocar lo que se ve: nunca aparece la vista vacía.
   */
  const go = useCallback(
    (k: number, view: SpreadView = tab.view, closeKind: 'close' | 'closeBack' = 'close') => {
      const next = Math.max(-1, Math.min(lastSpread, k))
      if ((next === spread && view === tab.view) || !notebook) return
      const token = ++navToken.current
      const proceed = () => {
        if (token !== navToken.current) return
        void flushSaves()
        const pageOf = (id: string | undefined) => (id ? (pages.current.get(id) ?? null) : null)
        const now = sideIds(spread)
        const from = { left: pageOf(now.left), right: pageOf(now.right) }
        const forward = next > spread || (next === spread && view === 'right')
        const animate = spread >= 0 && next >= 0 && !prefersReducedMotion()
        if (next === -1 && spread >= 0 && !prefersReducedMotion()) {
          // Cerrar: la tapa (o la contratapa) gira sobre el lomo hasta quedar cerrada.
          setFlip(null)
          setCoverMotion({
            id: ++motionId.current,
            kind: closeKind,
            under: closeKind === 'closeBack' ? from.left : (from.right ?? from.left),
            inside: pageOf(COVER_PAGES.inside),
            back: pageOf(COVER_PAGES.back),
            front: pageOf(COVER_PAGES.front),
            view: tab.view,
            cam: cameraMemory.get(tab.id) ?? defaultCamera(tab.view)
          })
        } else if (animate && view === 'both' && tab.view === 'both') {
          setFlip({
            id: ++flipId.current,
            kind: 'turn',
            dir: forward ? 'forward' : 'back',
            from,
            res: currentFaceRes()
          })
        } else if (animate && view !== 'both' && tab.view !== 'both') {
          setFlip({
            id: ++flipId.current,
            kind: 'slide',
            dir: forward ? 'forward' : 'back',
            from,
            side: view,
            res: currentFaceRes()
          })
        } else setFlip(null)
        if (view !== tab.view) vaultState.setView(tab.id, view)
        if (next !== spread) vaultState.setSpread(tab.id, next)
      }
      const target = next >= 0 ? sideIds(next) : {}
      const missing = [target.left, target.right].filter((id): id is string => !!id && !pages.current.has(id))
      if (missing.length === 0) return proceed()
      Promise.all(missing.map(getPage))
        .then(proceed)
        .catch((e) => notify(`No se pudo leer una hoja: ${errorMessage(e)}`, 'error'))
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lastSpread, spread, tab.id, tab.view, notebook, getPage]
  )

  /** Página siguiente/anterior: viendo una sola hoja, se avanza hoja por hoja. */
  const step = useCallback(
    (dir: 1 | -1) => {
      const view = tab.view
      if (view === 'both' || spread < 0) return go(spread + dir)
      if (dir > 0) {
        if (view === 'left') go(spread, 'right')
        else if (spread < lastSpread) go(spread + 1, 'left')
      } else {
        if (view === 'right') go(spread, 'left')
        else if (spread > 0) go(spread - 1, 'right')
        else go(-1)
      }
    },
    [go, spread, lastSpread, tab.view]
  )
  const canStepForward = spread < lastSpread || (tab.view === 'left' && spread >= 0)

  useEffect(() => {
    if (!notebook) return
    const range =
      spread === -1
        ? `Tapa · ${total} hojas`
        : (() => {
            const a = Math.max(1, leftIndex(spread) + 1)
            const b = Math.min(total, rightIndex(spread) + 1)
            return a > b
              ? `Contratapa · ${total} hojas`
              : a === b
                ? `Hoja ${a} de ${total}`
                : `Hojas ${a}–${b} de ${total}`
          })()
    useVault.setState({ location: `${notebook.title} · ${range}` })
  }, [notebook, spread, total])

  // Comandos de la libreta abierta (paleta y atajos; ver store/commands.ts).
  useCommandHandlers(() => {
    const { setTool, setSize } = useTools.getState()
    const inside = () => spread >= 0
    const exportable = () => !!exportPlan()?.real.length
    return [
      { id: 'page.next', run: () => step(1), enabled: () => canStepForward },
      { id: 'page.prev', run: () => step(-1), enabled: () => spread > -1 },
      { id: 'page.cover', run: () => go(-1), enabled: () => spread > -1 },
      { id: 'page.last', run: () => go(lastSpread), enabled: () => spread < lastSpread },
      {
        id: 'page.insert',
        run: () => {
          const li = leftIndex(spread)
          const ri = rightIndex(spread)
          const current = tab.view === 'left' || ri >= total ? li : ri
          void insertPage(Math.max(0, current) + 1)
        },
        enabled: inside
      },
      { id: 'view.both', run: () => vaultState.setView(tab.id, 'both'), enabled: () => tab.view !== 'both' },
      { id: 'view.left', run: () => vaultState.setView(tab.id, 'left'), enabled: () => tab.view !== 'left' },
      { id: 'view.right', run: () => vaultState.setView(tab.id, 'right'), enabled: () => tab.view !== 'right' },
      { id: 'tool.pen', run: () => setTool('pen') },
      { id: 'tool.pencil', run: () => setTool('pencil') },
      { id: 'tool.marker', run: () => setTool('marker') },
      { id: 'tool.text', run: () => setTool('text') },
      { id: 'tool.highlighter', run: () => setTool('highlighter') },
      { id: 'tool.eraser', run: () => setTool('eraser') },
      { id: 'tool.hand', run: () => useTools.getState().setMode('hand') },
      { id: 'tool.shape', run: () => useTools.getState().setMode('shape') },
      { id: 'tool.ruler', run: toggleRuler },
      { id: 'size.1', run: () => setSize(0) },
      { id: 'size.2', run: () => setSize(1) },
      { id: 'size.3', run: () => setSize(2) },
      { id: 'edit.undo', run: () => engine.current?.undo(), enabled: () => useTools.getState().canUndo },
      {
        id: 'export.pdf',
        run: () => {
          const p = exportPlan()
          if (p) void exportPdf([p.sides], p.cover, p.base)
        },
        enabled: exportable
      },
      {
        id: 'export.png',
        run: () => {
          const p = exportPlan()
          if (p) void exportPng(p.sides, p.cover, p.base)
        },
        enabled: exportable
      },
      { id: 'export.notebook', run: () => void exportPlan()?.all(), enabled: () => !!notebook }
    ]
  })

  // ── Cambios ────────────────────────────────────────

  const onPageChange = useCallback((page: Page) => {
    schedulePageSave(pathRef.current, page)
    bumpThumb(page.id)
  }, [])
  const onEngine = useCallback((e: InkEngine | null) => (engine.current = e), [])
  const onFlipDone = useCallback(() => setFlip(null), [])

  const saveNotebook = async (nb: Notebook) => {
    setNotebook(nb)
    try {
      await api.notebook.save(pathRef.current, nb)
      // El explorador muestra la tapa y la cantidad de hojas.
      void refreshTree()
    } catch (e) {
      notify(`No se pudo guardar la libreta: ${errorMessage(e)}`, 'error')
    }
  }

  const insertPage = async (at: number) => {
    if (!notebook) return
    const ids = [...notebook.pages]
    const id = crypto.randomUUID()
    ids.splice(at, 0, id)
    // La hoja nueva está vacía: se conoce sin leer el disco, así aparece al instante.
    pages.current.set(id, blankPage(id, notebook))
    await saveNotebook({ ...notebook, pages: ids })
    vaultState.setSpread(tab.id, spreadOf(at))
  }

  const deletePage = async (index: number) => {
    if (!notebook || notebook.pages.length <= 1) return
    const id = notebook.pages[index]
    const inked = (pages.current.get(id)?.strokes.length ?? 0) > 0
    const ok = await askConfirm(
      `Borrar la hoja ${index + 1}`,
      inked
        ? 'La hoja tiene contenido. Su archivo se va a mover a la papelera del sistema.'
        : 'Se va a quitar esta hoja vacía de la libreta.',
      'Borrar hoja',
      true
    )
    if (!ok) return
    await flushSaves()
    try {
      await api.notebook.deletePage(pathRef.current, id)
    } catch (e) {
      return notify(errorMessage(e), 'error')
    }
    pages.current.delete(id)
    const ids = notebook.pages.filter((p) => p !== id)
    await saveNotebook({ ...notebook, pages: ids })
    vaultState.setSpread(tab.id, Math.min(spread, lastSpreadFor(ids.length)))
  }

  /** La plantilla es solo el fondo: se puede cambiar siempre, sin tocar la tinta. */
  const setTemplate = (page: Page, template: TemplateRef) => {
    if (JSON.stringify(page.template) === JSON.stringify(template)) return
    page.template = template
    onPageChange(page)
    rerender()
  }

  /** El color de papel se puede cambiar siempre: no toca la tinta. */
  const setPaper = (page: Page, paperColor: string) => {
    if (page.paperColor === paperColor) return
    page.paperColor = paperColor
    onPageChange(page)
    rerender()
  }

  /** Ir a una hoja desde las miniaturas: en vista de una hoja, se muestra ese lado. */
  const openPage = (index: number) => {
    go(spreadOf(index), tab.view === 'both' ? 'both' : index % 2 === 1 ? 'left' : 'right')
  }

  /** Qué se exporta: las hojas a la vista (el spread, o la hoja elegida) o la libreta entera. */
  const exportPlan = () => {
    if (!notebook) return null
    const li = leftIndex(spread)
    const ri = rightIndex(spread)
    const side = (i: number): Side => {
      const id = notebook.pages[i]
      return id ? (pages.current.get(id) ?? null) : null
    }
    const indices = tab.view === 'left' ? [li] : tab.view === 'right' ? [ri] : [li, ri]
    const sides = indices.map(side)
    const real = indices.filter((i) => side(i))
    const label =
      real.length === 1
        ? `Hoja ${real[0] + 1}`
        : real.length === 2
          ? `Hojas ${real[0] + 1}–${real[1] + 1}`
          : 'Esta vista'
    const base = `${notebook.title} - ${real.map((i) => i + 1).join('-')}`
    const cover = notebook.cover.color
    const all = async () => {
      try {
        const list = await Promise.all(notebook.pages.map(getPage))
        await exportPdf(
          list.map((p) => [p]),
          cover,
          notebook.title
        )
      } catch (err) {
        notify(`No se pudo exportar: ${errorMessage(err)}`, 'error')
      }
    }
    return { sides, real, label, base, cover, all }
  }

  const exportMenu = (e: { clientX: number; clientY: number; preventDefault(): void }) => {
    const plan = exportPlan()
    if (!plan) return
    const { sides, real, label, base, cover, all } = plan
    openMenu(e, [
      {
        label: `${label} como PDF`,
        icon: <FileText size={14} />,
        disabled: !real.length,
        onClick: () => void exportPdf([sides], cover, base)
      },
      {
        label: `${label} como PNG`,
        icon: <FileImage size={14} />,
        disabled: !real.length,
        onClick: () => void exportPng(sides, cover, base)
      },
      'separator',
      {
        label: `Libreta entera como PDF (${total} hojas)`,
        icon: <Download size={14} />,
        onClick: () => void all()
      }
    ])
  }

  /**
   * Abrir la tapa: gira sobre el lomo y deja ver la hoja 1. Viendo solo la hoja
   * izquierda (que sería el interior de la tapa), se pasa a la derecha.
   */
  const openView: SpreadView = tab.view === 'left' ? 'right' : tab.view
  const openCover = () => {
    if (!notebook || coverMotion) return
    if (prefersReducedMotion()) return go(0, openView)
    void getPage(notebook.pages[0])
      .then((page) =>
        setCoverMotion({
          id: ++motionId.current,
          kind: 'open',
          under: page,
          inside: pages.current.get(COVER_PAGES.inside) ?? null,
          back: pages.current.get(COVER_PAGES.back) ?? null,
          front: pages.current.get(COVER_PAGES.front) ?? null,
          view: openView,
          cam: cameraMemory.get(tab.id) ?? defaultCamera(openView)
        })
      )
      .catch(() => go(0, openView))
  }
  const closeBook = () => go(-1, tab.view, 'closeBack')

  // En la tapa, la hoja 1 se lee de antemano: abrir no espera al disco.
  useEffect(() => {
    if (notebook && spread === -1 && notebook.pages[0]) void getPage(notebook.pages[0]).catch(() => {})
  }, [notebook, spread, getPage])

  const motionLayer = coverMotion && notebook && (
    <CoverMotionLayer
      key={coverMotion.id}
      motion={coverMotion}
      notebook={notebook}
      res={currentFaceRes()}
      onLanded={() => {
        setCoverLanded(true)
        if (coverMotion.kind === 'open') go(0, coverMotion.view)
      }}
      onDone={() => {
        setCoverMotion(null)
        setCoverLanded(false)
      }}
    />
  )
  // La tapa de verdad se esconde mientras gira la de la animación.
  const viewClass = `notebook-view ${coverMotion && !coverLanded ? 'cover-moving' : ''}`

  // La lapicera negra no se ve en papel oscuro: si la tinta es la de por defecto, se pasa
  // sola a blanca (y de vuelta a negra en papel claro). Un color elegido a mano no se toca.
  useEffect(() => {
    if (!notebook || spread < 0) return
    const sides = sideIds(spread)
    const ids = tab.view === 'left' ? [sides.left] : tab.view === 'right' ? [sides.right] : [sides.left, sides.right]
    const visible = ids.map((id) => (id ? pages.current.get(id) : undefined)).filter((p): p is Page => !!p)
    if (!visible.length) return
    const dark = visible.every((p) => isDarkPaper(p.paperColor))
    const light = visible.every((p) => !isDarkPaper(p.paperColor))
    const { inkColor } = useTools.getState()
    if (dark && inkColor === DEFAULT_INK.light) useTools.setState({ inkColor: DEFAULT_INK.dark })
    else if (light && inkColor === DEFAULT_INK.dark) useTools.setState({ inkColor: DEFAULT_INK.light })
  })

  // ── Render ─────────────────────────────────────────

  if (!notebook) return <div className="notebook-view loading" />

  if (spread === -1) {
    return (
      <div className={viewClass}>
        <div className="notebook-stage">
          <CoverStage
            notebook={notebook}
            front={pages.current.get(COVER_PAGES.front) ?? null}
            onOpen={openCover}
            onChange={(nb) => void saveNotebook(nb)}
            onPageChange={onPageChange}
            onEngine={onEngine}
          />
          <Toolbar onUndo={() => engine.current?.undo()} />
          <NavButtons onPrev={null} onNext={openCover} />
          {motionLayer}
        </div>
        {pagesOpen && (
          <PagesPanel notebook={notebook} spread={spread} view={tab.view} getPage={getPage} onOpen={openPage} />
        )}
      </div>
    )
  }

  const li = leftIndex(spread)
  const ri = rightIndex(spread)
  const { left: leftId, right: rightId } = sideIds(spread)
  const leftCover = leftId === COVER_PAGES.inside
  const rightCover = rightId === COVER_PAGES.back
  const left = leftId ? pages.current.get(leftId) : undefined
  const right = rightId ? pages.current.get(rightId) : undefined
  // Esperar a que estén las hojas que existen, para no montar el motor dos veces.
  if ((leftId && !left) || (rightId && !right)) return <div className="notebook-view loading" />

  const footer = (page: Page, index: number) => (
    <PageFooter
      page={page}
      index={index}
      canDelete={total > 1}
      onTemplate={(t) => setTemplate(page, t)}
      onPaper={(c) => setPaper(page, c)}
      onInsertBefore={() => insertPage(index)}
      onInsertAfter={() => insertPage(index + 1)}
      onDelete={() => deletePage(index)}
    />
  )

  return (
    <div className={viewClass}>
      <div className="notebook-stage">
        <Spread
          tabId={tab.id}
          left={{
            page: left ?? null,
            cover: leftCover,
            placeholder: leftCover ? (
              <div className="inner-cover writable" />
            ) : (
              <div className="inner-cover" style={{ background: notebook.cover.color }} />
            ),
            footer: left && !leftCover && footer(left, li)
          }}
          right={{
            page: right ?? null,
            cover: rightCover,
            placeholder: (
              <div className="inner-cover back writable">
                <div className="back-actions">
                  <button className="btn add-page" onClick={() => insertPage(total)}>
                    <Plus size={15} /> Agregar hoja
                  </button>
                  <button className="btn close-book" onClick={closeBook} title={'Cerrar la libreta' + shortcutHint('page.cover')}>
                    <BookX size={15} /> Cerrar libreta
                  </button>
                </div>
              </div>
            ),
            footer: right && !rightCover && footer(right, ri)
          }}
          onPageChange={onPageChange}
          onEngine={onEngine}
          coverColor={notebook.cover.color}
          fadeIn={!coverMotion}
          flip={flip}
          onFlipDone={onFlipDone}
          view={tab.view}
          onView={(v) => vaultState.setView(tab.id, v)}
          extraControls={
            <>
              <button className="tb-btn" title="Exportar" onClick={exportMenu}>
                <Download size={17} />
              </button>
              <button
                className={`tb-btn ${pagesOpen ? 'active' : ''}`}
                title={'Miniaturas de hojas' + shortcutHint('view.pages')}
                onClick={() => useVault.setState({ pagesOpen: !pagesOpen })}
              >
                <LayoutGrid size={17} />
              </button>
            </>
          }
        />
        <Toolbar onUndo={() => engine.current?.undo()} />
        <NavButtons onPrev={() => step(-1)} onNext={canStepForward ? () => step(1) : null} />
        {motionLayer}
      </div>
      {pagesOpen && (
        <PagesPanel notebook={notebook} spread={spread} view={tab.view} getPage={getPage} onOpen={openPage} />
      )}
    </div>
  )
}

function blankPage(id: string, nb: Notebook): Page {
  return {
    version: 1,
    id,
    size: { w: 210, h: 297 },
    template: nb.defaultTemplate,
    paperColor: nb.paperColor,
    strokes: []
  }
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function NavButtons({ onPrev, onNext }: { onPrev: (() => void) | null; onNext: (() => void) | null }) {
  const hint = useHints()
  return (
    <>
      <button
        className="nav-btn prev"
        disabled={!onPrev}
        onClick={onPrev ?? undefined}
        title={'Anterior' + hint('page.prev')}
      >
        <ChevronLeft size={22} />
      </button>
      <button
        className="nav-btn next"
        disabled={!onNext}
        onClick={onNext ?? undefined}
        title={'Siguiente' + hint('page.next')}
      >
        <ChevronRight size={22} />
      </button>
    </>
  )
}

interface FooterProps {
  page: Page
  index: number
  canDelete: boolean
  onTemplate: (t: TemplateRef) => void
  onPaper: (color: string) => void
  onInsertBefore: () => void
  onInsertAfter: () => void
  onDelete: () => void
}

function PageFooter({
  page,
  index,
  canDelete,
  onTemplate,
  onPaper,
  onInsertBefore,
  onInsertAfter,
  onDelete
}: FooterProps) {
  return (
    <div className="page-footer">
      <span className="page-number">{index + 1}</span>
      <button
        className="link-btn"
        title="Cambiar la plantilla de esta hoja"
        onClick={(e) => openMenu(e, templateMenu(page, onTemplate))}
      >
        {templateName(page.template)}
      </button>
      <button
        className="icon-btn"
        title="Más opciones"
        onClick={(e) =>
          openMenu(e, [
            {
              label: `Papel: ${paperName(page.paperColor).toLowerCase()}…`,
              icon: <i className="menu-swatch" style={{ background: page.paperColor }} />,
              // Los colores van en un menú aparte, en el mismo lugar: son muchos para mezclarlos.
              onClick: () =>
                openMenu(
                  { clientX: e.clientX, clientY: e.clientY, preventDefault() {} },
                  PAPER_COLORS.map((p) => ({
                    label: p.name + (p.value === page.paperColor ? '  ✓' : ''),
                    icon: <i className="menu-swatch" style={{ background: p.value }} />,
                    onClick: () => onPaper(p.value)
                  }))
                )
            },
            'separator' as const,
            {
              label: 'Insertar hoja antes',
              icon: <CopyPlus size={14} />,
              onClick: onInsertBefore
            },
            {
              label: 'Insertar hoja después',
              icon: <CopyPlus size={14} />,
              onClick: onInsertAfter
            },
            'separator',
            {
              label: 'Borrar hoja',
              icon: <Trash2 size={14} />,
              danger: true,
              disabled: !canDelete,
              onClick: onDelete
            }
          ])
        }
      >
        <MoreHorizontal size={15} />
      </button>
    </div>
  )
}

/** Plantillas incluidas, las propias del vault, y armar o editar una. */
function templateMenu(page: Page, onTemplate: (t: TemplateRef) => void): MenuItem[] {
  const current = page.template
  const own = current.id === 'custom' ? customOptions(current) : null
  const library = useTemplates.getState().list
  const inLibrary = own && library.find((t) => t.id === own.tpl)
  const edit = async (editing: boolean) => {
    const initial = editing && inLibrary
      ? { ...inLibrary, ref: current }
      : { id: '', name: own ? `${own.name} (copia)` : 'Mi plantilla', ref: startingRef(current) }
    if (!editing) initial.ref = { ...initial.ref, options: { ...initial.ref.options, name: initial.name } }
    const saved = await askTemplate(initial, editing, page.paperColor)
    if (saved) onTemplate(saved.ref)
  }
  const items: MenuItem[] = TEMPLATES.map((t) => ({
    label: t.name + (t.id === current.id ? '  ✓' : ''),
    onClick: () => onTemplate(t.ref)
  }))
  if (library.length) {
    items.push('separator')
    for (const t of library) {
      items.push({
        label: t.name + (own?.tpl === t.id ? '  ✓' : ''),
        onClick: () => onTemplate(t.ref)
      })
    }
  }
  items.push('separator', { label: 'Nueva plantilla…', icon: <Plus size={14} />, onClick: () => edit(false) })
  if (inLibrary) items.push({ label: `Editar «${inLibrary.name}»…`, icon: <Pencil size={14} />, onClick: () => edit(true) })
  return items
}
