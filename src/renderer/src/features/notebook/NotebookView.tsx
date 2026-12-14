import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, CopyPlus, MoreHorizontal, Plus, Trash2 } from 'lucide-react'
import type { Notebook, Page, TemplateRef } from '@shared/types'
import { api, errorMessage } from '../../api'
import { askConfirm, notify, openMenu, useDialog } from '../../store/ui'
import { useTools } from '../../store/tools'
import { useVault, vaultState, type Tab } from '../../store/vault'
import type { InkEngine } from '../ink/InkEngine'
import { PAPER_COLORS, TEMPLATES, templateName } from '../templates/templates'
import { Toolbar } from '../toolbar/Toolbar'
import { Cover } from './Cover'
import { flushSaves, schedulePageSave } from './saver'
import type { Face, FlipState } from './PageFlip'
import { Spread } from './Spread'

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
  const pathRef = useRef(tab.path)
  pathRef.current = tab.path

  const spread = tab.spread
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

  // Hojas del spread visible y de los vecinos, para que pasar de página sea instantáneo.
  useEffect(() => {
    if (!notebook) return
    const wanted = [-1, 0, 1]
      .flatMap((d) => [leftIndex(spread + d), rightIndex(spread + d)])
      .map((i) => notebook.pages[i])
      .filter((id): id is string => !!id && !pages.current.has(id))
    if (wanted.length === 0) return
    let cancelled = false
    Promise.all(
      wanted.map(async (id) => {
        const stored = await api.notebook.loadPage(pathRef.current, id)
        return stored ?? blankPage(id, notebook)
      })
    )
      .then((loaded) => {
        if (cancelled) return
        for (const p of loaded) if (!pages.current.has(p.id)) pages.current.set(p.id, p)
        rerender()
      })
      .catch((e) => notify(`No se pudo leer una hoja: ${errorMessage(e)}`, 'error'))
    return () => {
      cancelled = true
    }
  }, [notebook, spread])

  // ── Navegación ─────────────────────────────────────

  const go = useCallback(
    (k: number) => {
      const next = Math.max(-1, Math.min(lastSpread, k))
      if (next === spread) return
      void flushSaves()
      // Entre spreads, la hoja gira; desde y hacia la tapa el cambio es directo.
      if (notebook && spread >= 0 && next >= 0 && engine.current && !prefersReducedMotion()) {
        const [inkL, inkR] = engine.current.snapshotHalves()
        const face = (index: number, ink: HTMLCanvasElement): Face => {
          const id = notebook.pages[index]
          const page = id ? (pages.current.get(id) ?? null) : null
          return { page, ink: page ? ink : null }
        }
        setFlip({
          id: ++flipId.current,
          dir: next > spread ? 'forward' : 'back',
          from: { left: face(leftIndex(spread), inkL), right: face(rightIndex(spread), inkR) }
        })
      } else {
        setFlip(null)
      }
      vaultState.setSpread(tab.id, next)
    },
    [lastSpread, spread, tab.id, notebook]
  )

  useEffect(() => {
    if (!notebook) return
    const range =
      spread === -1
        ? `Tapa · ${total} hojas`
        : (() => {
            const a = Math.max(1, leftIndex(spread) + 1)
            const b = Math.min(total, rightIndex(spread) + 1)
            return a > b ? `Contratapa · ${total} hojas` : a === b ? `Hoja ${a} de ${total}` : `Hojas ${a}–${b} de ${total}`
          })()
    useVault.setState({ location: `${notebook.title} · ${range}` })
  }, [notebook, spread, total])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (useDialog.getState().dialog || isTyping(e)) return
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        engine.current?.undo()
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const { setTool, setSize } = useTools.getState()
      switch (e.key) {
        case 'ArrowRight':
        case 'PageDown':
          return go(spread + 1)
        case 'ArrowLeft':
        case 'PageUp':
          return go(spread - 1)
        case 'Home':
          return go(-1)
        case 'End':
          return go(lastSpread)
      }
      const k = e.key.toLowerCase()
      if (k === 'p') setTool('pen')
      else if (k === 'l') setTool('pencil')
      else if (k === 'h') setTool('highlighter')
      else if (k === 'e') setTool('eraser')
      else if (k >= '1' && k <= '3') setSize(Number(k) - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, spread, lastSpread])

  // ── Cambios ────────────────────────────────────────

  const onPageChange = useCallback((page: Page) => schedulePageSave(pathRef.current, page), [])
  const onEngine = useCallback((e: InkEngine | null) => (engine.current = e), [])
  const onFlipDone = useCallback(() => setFlip(null), [])

  const saveNotebook = async (nb: Notebook) => {
    setNotebook(nb)
    try {
      await api.notebook.save(pathRef.current, nb)
    } catch (e) {
      notify(`No se pudo guardar la libreta: ${errorMessage(e)}`, 'error')
    }
  }

  const insertPage = async (at: number) => {
    if (!notebook) return
    const ids = [...notebook.pages]
    ids.splice(at, 0, crypto.randomUUID())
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

  const setTemplate = (page: Page, template: TemplateRef) => {
    if (page.strokes.length > 0) return
    page.template = template
    schedulePageSave(pathRef.current, page)
    rerender()
  }

  /** El color de papel se puede cambiar siempre: no toca la tinta. */
  const setPaper = (page: Page, paperColor: string) => {
    if (page.paperColor === paperColor) return
    page.paperColor = paperColor
    schedulePageSave(pathRef.current, page)
    rerender()
  }

  // ── Render ─────────────────────────────────────────

  if (!notebook) return <div className="notebook-view loading" />

  if (spread === -1) {
    return (
      <div className="notebook-view">
        <Cover notebook={notebook} onOpen={() => go(0)} />
        <NavButtons onPrev={null} onNext={() => go(0)} />
      </div>
    )
  }

  const li = leftIndex(spread)
  const ri = rightIndex(spread)
  const leftId = notebook.pages[li]
  const rightId = notebook.pages[ri]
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
    <div className="notebook-view">
      <Spread
        left={{
          page: left ?? null,
          placeholder: <div className="inner-cover" style={{ background: notebook.cover.color }} />,
          footer: left && footer(left, li)
        }}
        right={{
          page: right ?? null,
          placeholder: (
            <div className="inner-cover back" style={{ background: notebook.cover.color }}>
              <button className="btn add-page" onClick={() => insertPage(total)}>
                <Plus size={15} /> Agregar hoja
              </button>
            </div>
          ),
          footer: right && footer(right, ri)
        }}
        onPageChange={onPageChange}
        onEngine={onEngine}
        coverColor={notebook.cover.color}
        flip={flip}
        onFlipDone={onFlipDone}
      />
      <Toolbar onUndo={() => engine.current?.undo()} />
      <NavButtons onPrev={() => go(spread - 1)} onNext={spread < lastSpread ? () => go(spread + 1) : null} />
    </div>
  )
}

function blankPage(id: string, nb: Notebook): Page {
  return { version: 1, id, size: { w: 210, h: 297 }, template: nb.defaultTemplate, paperColor: nb.paperColor, strokes: [] }
}

function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
}

function NavButtons({ onPrev, onNext }: { onPrev: (() => void) | null; onNext: (() => void) | null }) {
  return (
    <>
      <button className="nav-btn prev" disabled={!onPrev} onClick={onPrev ?? undefined} title="Anterior (←)">
        <ChevronLeft size={22} />
      </button>
      <button className="nav-btn next" disabled={!onNext} onClick={onNext ?? undefined} title="Siguiente (→)">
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

function PageFooter({ page, index, canDelete, onTemplate, onPaper, onInsertBefore, onInsertAfter, onDelete }: FooterProps) {
  const locked = page.strokes.length > 0
  return (
    <div className="page-footer">
      <span className="page-number">{index + 1}</span>
      <button
        className="link-btn"
        disabled={locked}
        title={locked ? 'La plantilla queda fija cuando la hoja tiene tinta' : 'Cambiar la plantilla de esta hoja'}
        onClick={(e) =>
          openMenu(
            e,
            TEMPLATES.map((t) => ({
              label: t.name + (t.id === page.template.id ? '  ✓' : ''),
              onClick: () => onTemplate(t.ref)
            }))
          )
        }
      >
        {templateName(page.template.id)}
      </button>
      <button
        className="icon-btn"
        title="Más opciones"
        onClick={(e) =>
          openMenu(e, [
            ...PAPER_COLORS.map((p) => ({
              label: `Papel ${p.name.toLowerCase()}` + (p.value === page.paperColor ? '  ✓' : ''),
              icon: <i className="menu-swatch" style={{ background: p.value }} />,
              onClick: () => onPaper(p.value)
            })),
            'separator' as const,
            { label: 'Insertar hoja antes', icon: <CopyPlus size={14} />, onClick: onInsertBefore },
            { label: 'Insertar hoja después', icon: <CopyPlus size={14} />, onClick: onInsertAfter },
            'separator',
            { label: 'Borrar hoja', icon: <Trash2 size={14} />, danger: true, disabled: !canDelete, onClick: onDelete }
          ])
        }
      >
        <MoreHorizontal size={15} />
      </button>
    </div>
  )
}
