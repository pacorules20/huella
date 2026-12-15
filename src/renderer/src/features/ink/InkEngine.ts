import { A4, type InkPoint, type Mm, type Page, type Sticker, type Stroke, type Tool } from '@shared/types'
import { drawTemplate, type MmRect } from '../templates/drawTemplate'
import { addDiscs, firstDisc, segmentCount, segmentDiscs, stableSegmentCount, strokeDiscs, type Disc } from './geometry'
import { drawContent, inkFill, LOOKS, strokeGeometry } from './render'
import { onStickerLoaded } from '../stickers/images'
import { appendPoint, round2, simulatedPressure, type InputState } from './input'
import { mapPressure, penIntent } from '../../store/pen'
import type { ShapeKind } from '../../store/tools'
import { shapePoints } from './shapes'
import { rulerEdge, useRuler } from '../ruler/rulerState'

/** Una hoja dentro del spread, con su desplazamiento horizontal en mm. */
export interface PageSlot {
  page: Page
  x: Mm
}

export interface ToolState {
  tool: Tool
  color: string
  size: Mm
  /** Con forma, arrastrar dibuja esa forma en vez de un trazo a mano. */
  shape?: ShapeKind
}

/**
 * Cámara: un punto del spread (mm) se ve en `pantalla = s · R(r) · mm + t`
 * (px CSS, relativo a la vista; `r` es el giro de la vista en radianes).
 */
export interface Camera {
  s: number
  r: number
  tx: number
  ty: number
}

/** mm del spread → px de la vista. */
export function toScreen(c: Camera, x: Mm, y: Mm): { x: number; y: number } {
  const cos = Math.cos(c.r)
  const sin = Math.sin(c.r)
  return {
    x: c.s * (x * cos - y * sin) + c.tx,
    y: c.s * (x * sin + y * cos) + c.ty
  }
}

/** px de la vista → mm del spread. */
export function toWorld(c: Camera, px: number, py: number): { x: Mm; y: Mm } {
  const cos = Math.cos(c.r)
  const sin = Math.sin(c.r)
  const dx = (px - c.tx) / c.s
  const dy = (py - c.ty) / c.s
  return { x: dx * cos + dy * sin, y: -dx * sin + dy * cos }
}

/** Canvas del tamaño de la vista, uno encima del otro. */
export interface Layers {
  /** Sombra, papel, plantilla y lomo. */
  base: HTMLCanvasElement
  /** Tinta confirmada y stickers, apilados en el orden en que se agregaron. */
  ink: HTMLCanvasElement
  /** Trazo en curso: un grupo con dos canvas (lo ya fijo y la punta). */
  liveGroup: HTMLElement
  stable: HTMLCanvasElement
  tail: HTMLCanvasElement
}

interface Slot extends PageSlot {
  /** Copia de la tinta (y stickers) de la hoja a resolución fija, para mover y hacer zoom sin repintar trazos. */
  cache: HTMLCanvasElement | null
  cacheRes: number
}

interface ActiveStroke {
  pointerId: number
  slot: Slot
  stroke: Stroke
  input: InputState
  /** Segmentos de la línea central ya pintados de forma definitiva. */
  drawnSegments: number
  /** Último disco pintado de forma definitiva (de ahí sale el puente al siguiente). */
  lastDisc: Disc | null
  /** Para simular presión con mouse/dedo a partir de la velocidad. */
  lastTime: number
  /** Cuándo se apoyó (para distinguir un toque de un trazo). */
  startTime: number
  lastPos: [Mm, Mm]
  /** Forma en curso: desde dónde se arrastra (mm de la hoja). */
  shape?: { kind: ShapeKind; from: [Mm, Mm] }
  /** Trazo pegado al borde de la regla: recta por la que se desliza (mm de la hoja). */
  edge?: { ox: Mm; oy: Mm; dx: number; dy: number }
}

/** Resolución de la copia de cada hoja (px por mm): ~A4 a 1680×2376 como mucho. */
const CACHE_RES_MIN = 4
const CACHE_RES_MAX = 8
/** Tras este tiempo sin mover la cámara, la tinta se repinta nítida a la resolución exacta. */
const SETTLE_MS = 120

/**
 * Motor de la libreta, sin React: dibuja el spread como un lienzo con cámara.
 *
 * Los canvas son del tamaño de la ventana, no de la hoja: mover y hacer zoom
 * solo cambia la cámara y se repinta lo visible, así el costo no crece con el zoom.
 *
 *  - `base`: sombra, papel y plantilla, en vector. Se repinta en cada cuadro (es barato).
 *  - `ink`: la tinta. Mientras la cámara se mueve se pinta con la copia de cada hoja
 *    (una imagen, instantáneo); al quedarse quieta se repinta nítida, solo lo visible.
 *  - capa en vivo: el trazo en curso. Cada tramo se pinta una sola vez en `stable`;
 *    solo la punta se redibuja en `tail`. La transparencia de la herramienta va en el grupo.
 *
 * La goma es un trazo más que se compone con `destination-out` sobre la tinta:
 * borra por área y el modelo sigue siendo append-only.
 */
export class InkEngine {
  private readonly baseCtx: CanvasRenderingContext2D
  private readonly inkCtx: CanvasRenderingContext2D
  private readonly stableCtx: CanvasRenderingContext2D
  private readonly tailCtx: CanvasRenderingContext2D
  private readonly slots: Slot[]
  private cam: Camera = { s: 1, r: 0, tx: 0, ty: 0 }
  private w = 0
  private h = 0
  private dpr = 1
  /** Rango horizontal visible del spread (en vista de una sola hoja, la otra no se dibuja). */
  private range: [Mm, Mm] = [0, A4.w * 2]
  private rect: DOMRect | null = null
  private active: ActiveStroke | null = null
  private frame = 0
  private liveFrame = 0
  private pending = { base: false, ink: null as 'fast' | 'sharp' | null }
  private settleTimer = 0
  private idle = 0
  private penSeen = false
  private undoable: { slot: Slot; stroke: Stroke } | null = null
  /** La goma en curso sobre una hoja con stickers: se repinta la hoja con ella (ver `renderActive`). */
  private liveEraser: { slot: Slot; path: Path2D } | null = null
  /** En false, el lápiz no dibuja (por ejemplo, mientras se arrastra para mover la vista). */
  enabled = true
  /**
   * Sin papel ni sombra: solo la tinta, sobre lo que haya debajo (la tapa por fuera, que
   * ya tiene su color, imagen y stickers en el DOM).
   */
  bare = false
  /**
   * Si está, un toque (apoyar y levantar casi sin moverse) no deja tinta: llama a esto.
   * En la tapa cerrada, tocar abre la libreta y arrastrar escribe.
   */
  onTap: (() => void) | null = null
  /**
   * Con la herramienta de texto, un clic sobre una hoja pide escribir ahí (mm de la hoja).
   * Sin esto (la tapa por fuera), el clic cuenta como un toque.
   */
  onText: ((page: Page, slotX: Mm, x: Mm, y: Mm) => void) | null = null

  constructor(
    private readonly host: HTMLElement,
    private readonly layers: Layers,
    slots: PageSlot[],
    /** La herramienta elegida; con `'eraser'`, la goma (la punta de atrás del lápiz o un botón). */
    private readonly getTool: (override?: 'eraser') => ToolState,
    /** Se llama cada vez que una hoja cambia (trazo nuevo o deshacer), para guardarla. */
    private readonly onChange: (page: Page) => void
  ) {
    this.baseCtx = layers.base.getContext('2d', { alpha: true })!
    this.inkCtx = layers.ink.getContext('2d')!
    this.stableCtx = layers.stable.getContext('2d', { desynchronized: true })!
    this.tailCtx = layers.tail.getContext('2d', { desynchronized: true })!
    this.slots = slots.map((s) => ({ ...s, cache: null, cacheRes: 0 }))
  }

  attach(): () => void {
    const h = this.host
    h.addEventListener('pointerdown', this.onDown)
    h.addEventListener('pointermove', this.onMove)
    h.addEventListener('pointerup', this.onUp)
    h.addEventListener('pointercancel', this.onUp)
    const offStickers = onStickerLoaded(() => {
      // Las copias de tinta tienen los stickers adentro: se rearman con la imagen ya cargada.
      for (const s of this.slots) s.cache = null
      this.request(false, 'sharp')
    })
    return () => {
      offStickers()
      h.removeEventListener('pointerdown', this.onDown)
      h.removeEventListener('pointermove', this.onMove)
      h.removeEventListener('pointerup', this.onUp)
      h.removeEventListener('pointercancel', this.onUp)
      cancelAnimationFrame(this.frame)
      cancelAnimationFrame(this.liveFrame)
      clearTimeout(this.settleTimer)
      cancelIdleCallback(this.idle)
    }
  }

  get camera(): Camera {
    return this.cam
  }

  /** El sticker de más arriba bajo un punto de la pantalla, con su hoja. */
  stickerAt(clientX: number, clientY: number): { page: Page; sticker: Sticker } | null {
    const r = this.host.getBoundingClientRect()
    const { x, y } = toWorld(this.cam, clientX - r.left, clientY - r.top)
    for (const slot of this.visibleSlots()) {
      const list = slot.page.stickers ?? []
      for (let i = list.length - 1; i >= 0; i--) {
        const st = list[i]
        const dx = x - slot.x - st.x
        const dy = y - st.y
        const c = Math.cos(-st.rotation)
        const sn = Math.sin(-st.rotation)
        if (Math.abs(dx * c - dy * sn) <= st.w / 2 && Math.abs(dx * sn + dy * c) <= st.h / 2) {
          return { page: slot.page, sticker: st }
        }
      }
    }
    return null
  }

  /** Agrega un texto ya escrito a una hoja: queda como el último trazo (se puede deshacer). */
  addText(page: Page, stroke: Stroke): void {
    const slot = this.slots.find((s) => s.page === page)
    if (!slot || this.active) return
    page.strokes.push(stroke)
    slot.cache = null
    this.renderInk('sharp')
    this.undoable = { slot, stroke }
    this.onChange(page)
  }

  /** Avisa que una hoja cambió fuera del motor (stickers): se guarda y se repinta. */
  pageEdited(page: Page): void {
    for (const s of this.slots) if (s.page === page) s.cache = null
    this.request(false, 'sharp')
    this.onChange(page)
  }

  get drawing(): boolean {
    return this.active !== null
  }

  /** Tamaño de la vista en px CSS. Repinta en el acto (cambiar el tamaño borra los canvas). */
  setSize(w: number, h: number): void {
    this.w = w
    this.h = h
    this.dpr = window.devicePixelRatio || 1
    for (const c of [this.layers.base, this.layers.ink, this.layers.stable, this.layers.tail]) {
      c.width = Math.max(1, Math.round(w * this.dpr))
      c.height = Math.max(1, Math.round(h * this.dpr))
    }
    this.renderNow('sharp')
  }

  /** Qué parte del spread se dibuja, en mm. */
  setRange(x0: Mm, x1: Mm): void {
    this.range = [x0, x1]
    this.request(true, 'sharp')
  }

  /** Mueve la cámara: repinta rápido ahora y nítido cuando deje de moverse. */
  setCamera(cam: Camera, sharp = false): void {
    this.cam = cam
    this.request(true, sharp ? 'sharp' : 'fast')
    clearTimeout(this.settleTimer)
    if (!sharp) this.settleTimer = window.setTimeout(() => this.request(false, 'sharp'), SETTLE_MS)
  }

  /** Cambió el papel o la plantilla de una hoja: se repinta el fondo (la tinta no cambia). */
  refreshPaper(): void {
    this.request(true, null)
  }

  get canUndo(): boolean {
    return this.undoable !== null
  }

  /** Deshace solo el último trazo (una vez). No hay historial. */
  undo(): void {
    const u = this.undoable
    if (!u || this.active) return
    const strokes = u.slot.page.strokes
    const i = strokes.lastIndexOf(u.stroke)
    if (i !== -1) strokes.splice(i, 1)
    this.undoable = null
    u.slot.cache = null
    this.renderNow('sharp')
    this.onChange(u.slot.page)
  }

  // ── Pintado ─────────────────────────────────────────────

  private request(base: boolean, ink: 'fast' | 'sharp' | null): void {
    this.pending.base ||= base
    if (ink === 'sharp' || (ink === 'fast' && this.pending.ink !== 'sharp')) this.pending.ink = ink
    if (this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      const p = this.pending
      this.pending = { base: false, ink: null }
      if (p.base) this.renderBase()
      if (p.ink) this.renderInk(p.ink)
    })
  }

  private renderNow(ink: 'fast' | 'sharp'): void {
    cancelAnimationFrame(this.frame)
    this.frame = 0
    this.pending = { base: false, ink: null }
    this.renderBase()
    this.renderInk(ink)
    if (this.active) this.restartLive()
  }

  private visibleSlots(): Slot[] {
    const [x0, x1] = this.range
    return this.slots.filter((s) => s.x >= x0 - 0.01 && s.x + A4.w <= x1 + 0.01)
  }

  /** Rectángulo de la hoja que se ve en pantalla, en mm de la hoja. */
  private visibleRect(slot: Slot): MmRect {
    // Con la vista girada, lo visible es el rectángulo que envuelve las cuatro esquinas de la vista.
    const corners = [
      toWorld(this.cam, 0, 0),
      toWorld(this.cam, this.w, 0),
      toWorld(this.cam, 0, this.h),
      toWorld(this.cam, this.w, this.h)
    ]
    const xs = corners.map((p) => p.x)
    const ys = corners.map((p) => p.y)
    return {
      x0: Math.max(0, Math.min(...xs) - slot.x),
      y0: Math.max(0, Math.min(...ys)),
      x1: Math.min(A4.w, Math.max(...xs) - slot.x),
      y1: Math.min(A4.h, Math.max(...ys))
    }
  }

  /** Transformación de mm de una hoja a píxeles reales del canvas. */
  private pageTransform(ctx: CanvasRenderingContext2D, slotX: Mm): void {
    const { s, r, tx, ty } = this.cam
    const k = this.dpr * s
    const cos = Math.cos(r)
    const sin = Math.sin(r)
    ctx.setTransform(
      k * cos,
      k * sin,
      -k * sin,
      k * cos,
      this.dpr * (tx + slotX * s * cos),
      this.dpr * (ty + slotX * s * sin)
    )
  }

  private renderBase(): void {
    const ctx = this.baseCtx
    clear(ctx)
    if (this.bare) return
    const { s } = this.cam
    const [x0, x1] = this.range

    // Sombra de la libreta (incluye el lado de la tapa cuando no hay hoja).
    this.pageTransform(ctx, 0)
    // Redondeada solo en los bordes de afuera de la libreta (el lomo, si queda en un extremo, va recto).
    const rl = x0 <= 0 ? PAGE_CORNER : 0
    const rr = x1 >= A4.w * 2 ? PAGE_CORNER : 0
    ctx.save()
    ctx.fillStyle = '#2a2a2a'
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)'
    ctx.shadowBlur = 48 * this.dpr
    ctx.shadowOffsetY = 18 * this.dpr
    ctx.beginPath()
    ctx.roundRect(x0, 0, x1 - x0, A4.h, [rl, rr, rr, rl])
    ctx.fill()
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)'
    ctx.shadowBlur = 6 * this.dpr
    ctx.shadowOffsetY = 2 * this.dpr
    ctx.fill()
    ctx.restore()

    for (const slot of this.visibleSlots()) {
      const vis = this.visibleRect(slot)
      if (vis.x1 <= vis.x0 || vis.y1 <= vis.y0) continue
      this.pageTransform(ctx, slot.x)
      ctx.save()
      pagePath(ctx, slot.x)
      ctx.clip()
      drawTemplate(ctx, slot.page.template, slot.page.paperColor, s * this.dpr, vis)
      ctx.restore()
    }

    // Pliegue del lomo, como en un escaneo: una caída de luz apenas visible hacia el centro.
    if (x0 <= 0 && x1 >= A4.w * 2) {
      this.pageTransform(ctx, 0)
      const half = A4.w * 2 * 0.07
      const g = ctx.createLinearGradient(A4.w - half, 0, A4.w + half, 0)
      const stops: [number, number][] = [
        [0, 0],
        [0.2, 0.015],
        [0.36, 0.04],
        [0.45, 0.075],
        [0.495, 0.12],
        [0.5, 0.14],
        [0.505, 0.11],
        [0.55, 0.06],
        [0.64, 0.03],
        [0.8, 0.01],
        [1, 0]
      ]
      for (const [o, a] of stops) g.addColorStop(o, `rgba(0,0,0,${a})`)
      ctx.fillStyle = g
      ctx.fillRect(A4.w - half, 0, half * 2, A4.h)
    }
  }

  /**
   * `fast`: la copia de cada hoja, escalada (una imagen por hoja; instantáneo).
   * `sharp`: los trazos visibles, a la resolución exacta de la pantalla.
   */
  private renderInk(mode: 'fast' | 'sharp'): void {
    const ctx = this.inkCtx
    clear(ctx)
    for (const slot of this.visibleSlots()) {
      const vis = this.visibleRect(slot)
      if (vis.x1 <= vis.x0 || vis.y1 <= vis.y0) continue
      this.pageTransform(ctx, slot.x)
      ctx.save()
      pagePath(ctx, slot.x)
      ctx.clip()
      if (mode === 'fast') {
        const cache = this.ensureCache(slot)
        ctx.drawImage(cache, 0, 0, A4.w, A4.h)
      } else {
        const live = this.liveEraser?.slot === slot ? this.liveEraser.path : null
        drawContent(ctx, slot.page, vis, live)
      }
      ctx.restore()
    }
    if (mode === 'sharp') this.scheduleCaches()
  }

  /** La copia de una hoja, armada si hace falta. */
  private ensureCache(slot: Slot): HTMLCanvasElement {
    if (slot.cache) return slot.cache
    const res = Math.min(CACHE_RES_MAX, Math.max(CACHE_RES_MIN, Math.ceil(this.cam.s * this.dpr)))
    const c = document.createElement('canvas')
    c.width = Math.round(A4.w * res)
    c.height = Math.round(A4.h * res)
    const ctx = c.getContext('2d')!
    ctx.setTransform(res, 0, 0, res, 0, 0)
    drawContent(ctx, slot.page, null)
    slot.cache = c
    slot.cacheRes = res
    return c
  }

  /** Arma las copias cuando el navegador está libre, así el primer zoom no espera. */
  private scheduleCaches(): void {
    if (this.idle || this.slots.every((s) => s.cache)) return
    this.idle = requestIdleCallback(
      () => {
        this.idle = 0
        for (const s of this.slots) this.ensureCache(s)
      },
      { timeout: 1000 }
    )
  }

  /** Pinta un trazo terminado en la tinta visible y en la copia de su hoja. */
  private bake(slot: Slot, stroke: Stroke): void {
    const { path } = strokeGeometry(stroke)
    this.pageTransform(this.inkCtx, slot.x)
    fillStroke(this.inkCtx, stroke, path, true, slot.x)
    if (slot.cache) {
      const ctx = slot.cache.getContext('2d')!
      ctx.setTransform(slot.cacheRes, 0, 0, slot.cacheRes, 0, 0)
      fillStroke(ctx, stroke, path, true, slot.x)
    }
  }

  private clearLive(): void {
    clear(this.stableCtx)
    clear(this.tailCtx)
  }

  /** La cámara cambió durante un trazo: se vuelve a pintar el trazo en curso entero. */
  private restartLive(): void {
    const a = this.active
    if (!a) return
    this.clearLive()
    a.drawnSegments = 0
    a.lastDisc = null
    this.renderActive()
  }

  private scheduleLive(): void {
    if (this.liveFrame) return
    this.liveFrame = requestAnimationFrame(() => {
      this.liveFrame = 0
      this.renderActive()
    })
  }

  /** Pinta lo nuevo del trazo en curso: los tramos que quedaron fijos y la punta. */
  private renderActive(): void {
    const a = this.active
    if (!a) return
    const { stroke, slot } = a
    const pts = stroke.points
    const erasing = stroke.tool === 'eraser'
    if (a.shape) {
      // Una forma cambia entera con cada movimiento: se redibuja completa en la punta.
      clear(this.tailCtx)
      if (pts.length < 2) return
      const path = new Path2D()
      addDiscs(path, strokeDiscs(stroke, pts), null)
      this.pageTransform(this.tailCtx, slot.x)
      fillStroke(this.tailCtx, stroke, path, false, slot.x)
      return
    }
    if (erasing && slot.page.stickers?.length) {
      // Con stickers, borrar directo sobre la capa los borraría también: se repinta la hoja
      // entera con la goma en curso, que en cada tramo de tinta borra solo tinta.
      const path = new Path2D()
      addDiscs(path, strokeDiscs(stroke, pts), null)
      this.liveEraser = { slot, path }
      this.renderInk('sharp')
      return
    }
    // La goma borra directo sobre la tinta (y su copia); las demás herramientas van opacas a la capa en vivo.
    const stableCtx = erasing ? this.inkCtx : this.stableCtx
    const tailCtx = erasing ? this.inkCtx : this.tailCtx

    const paint = (ctx: CanvasRenderingContext2D, path: Path2D) => {
      this.pageTransform(ctx, slot.x)
      fillStroke(ctx, stroke, path, false, slot.x)
      if (erasing && slot.cache) {
        const c = slot.cache.getContext('2d')!
        c.setTransform(slot.cacheRes, 0, 0, slot.cacheRes, 0, 0)
        fillStroke(c, stroke, path, false, slot.x)
      }
    }

    // Tramos nuevos que ya no van a cambiar: se pintan una sola vez.
    const stableN = stableSegmentCount(pts.length)
    if (!a.lastDisc || a.drawnSegments < stableN) {
      const prev = a.lastDisc
      const discs: Disc[] = prev ? [] : [firstDisc(stroke, pts)]
      for (let i = a.drawnSegments; i < stableN; i++) segmentDiscs(stroke, pts, i, discs)
      const path = new Path2D()
      addDiscs(path, discs, prev)
      paint(stableCtx, path)
      a.lastDisc = discs[discs.length - 1] ?? prev
      a.drawnSegments = stableN
    }

    // La punta depende del último punto (provisorio): se redibuja cada cuadro.
    if (!erasing) clear(this.tailCtx)
    const tail: Disc[] = []
    for (let i = a.drawnSegments; i < segmentCount(pts.length); i++) segmentDiscs(stroke, pts, i, tail)
    if (tail.length > 0) {
      const path = new Path2D()
      addDiscs(path, tail, a.lastDisc)
      paint(tailCtx, path)
    }
  }

  // ── Entrada ─────────────────────────────────────────────

  private toSpread(e: PointerEvent): [Mm, Mm] {
    // Durante un trazo la vista no se mueve: se usa el rect guardado al empezar.
    const r = this.rect ?? this.host.getBoundingClientRect()
    const p = toWorld(this.cam, e.clientX - r.left, e.clientY - r.top)
    return [p.x, p.y]
  }

  private toPoint(e: PointerEvent, slot: Slot, pressure: number, edge?: ActiveStroke['edge']): InkPoint {
    let [x, y] = this.toSpread(e)
    x -= slot.x
    if (edge) {
      // Pegado a la regla: el punto se lleva a la recta del borde.
      const t = (x - edge.ox) * edge.dx + (y - edge.oy) * edge.dy
      x = edge.ox + t * edge.dx
      y = edge.oy + t * edge.dy
    }
    return [round2(x), round2(y), round2(pressure)]
  }

  /** Presión real del lápiz, o simulada por velocidad para mouse y dedo. */
  private pressureOf(e: PointerEvent, a: ActiveStroke | null): number {
    if (e.pointerType === 'pen') return mapPressure(e.pressure)
    if (!a) return simulatedPressure(0)
    const [x, y] = this.toSpread(e)
    const dt = Math.max(1, e.timeStamp - a.lastTime)
    const speed = Math.hypot(x - a.lastPos[0], y - a.lastPos[1]) / dt
    a.lastTime = e.timeStamp
    a.lastPos = [x, y]
    return simulatedPressure(speed)
  }

  private onDown = (e: PointerEvent): void => {
    if (this.active || !this.enabled) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    // Lápiz: un botón lateral puede mover la hoja (lo maneja la vista) o no hacer nada.
    const intent = penIntent(e)
    if (intent === 'pan' || intent === 'none') return
    // Un botón apretado con el lápiz en el aire también llega como "pointerdown": sin apoyar, no se dibuja.
    if (e.pointerType === 'pen' && e.pressure === 0) return
    // Botones y paneles que flotan sobre la hoja no dibujan.
    if (
      (e.target as Element | null)?.closest?.(
        '.view-controls, .sticker-placer-layer, .flip-layer, .page-footers, .half > *, .ruler, .text-editor'
      )
    )
      return
    if (e.pointerType === 'pen') this.penSeen = true
    // Rechazo de palma: si ya se usó un lápiz, el dedo no dibuja.
    if (e.pointerType === 'touch' && this.penSeen) return

    this.rect = this.host.getBoundingClientRect()
    const [x, y] = this.toSpread(e)
    const slot = this.visibleSlots().find((s) => x >= s.x && x <= s.x + A4.w && y >= 0 && y <= A4.h)
    if (!slot) {
      this.rect = null
      return
    }

    e.preventDefault()
    const t = this.getTool(intent === 'eraser' ? 'eraser' : undefined)
    if (t.tool === 'text') {
      this.rect = null
      if (this.onText) this.onText(slot.page, slot.x, x - slot.x, y)
      else this.onTap?.()
      return
    }
    try {
      // Así el trazo sigue aunque el lápiz salga de la hoja.
      this.host.setPointerCapture(e.pointerId)
    } catch {
      // El puntero ya no está activo: se dibuja igual, sin captura.
    }
    // Con la regla a la vista, un trazo a mano que arranca junto a su borde sale recto.
    let edge: ActiveStroke['edge']
    const ruler = useRuler.getState()
    if (!t.shape && ruler.on && ruler.pos) {
      const reach = Math.max(2, 22 / this.cam.s)
      const e2 = rulerEdge(ruler.pos, { x, y }, t.size / 2, reach)
      if (e2) edge = { ...e2, ox: e2.ox - slot.x }
    }
    this.layers.liveGroup.style.opacity = String(LOOKS[t.tool].alpha)
    this.layers.liveGroup.style.mixBlendMode = t.tool === 'highlighter' ? 'multiply' : 'normal'
    this.clearLive()

    this.active = {
      pointerId: e.pointerId,
      slot,
      input: { tail: false },
      drawnSegments: 0,
      lastDisc: null,
      lastTime: e.timeStamp,
      startTime: e.timeStamp,
      lastPos: [x, y],
      shape: t.shape ? { kind: t.shape, from: [x - slot.x, y] } : undefined,
      edge,
      stroke: {
        id: crypto.randomUUID(),
        tool: t.tool,
        color: t.color,
        size: t.size,
        points: t.shape ? [] : [this.toPoint(e, slot, this.pressureOf(e, null), edge)],
        simulated: e.pointerType !== 'pen',
        createdAt: Date.now()
      }
    }
    this.scheduleLive()
  }

  private onMove = (e: PointerEvent): void => {
    const a = this.active
    if (!a) {
      // Con un botón del lápiz ya apretado, apoyar la punta no manda otro "pointerdown":
      // llega como movimiento con la punta (bit 1) o la goma (bit 32) recién apoyadas.
      if (e.pointerType === 'pen' && e.pressure > 0 && e.buttons & (1 | 32)) this.onDown(e)
      return
    }
    if (e.pointerId !== a.pointerId) return
    if (a.shape) {
      const [x, y] = this.toSpread(e)
      const to: [Mm, Mm] = [x - a.slot.x, y]
      a.stroke.points = shapePoints(a.shape.kind, a.shape.from, to, e.shiftKey, a.stroke.size)
      this.scheduleLive()
      return
    }
    const events = e.getCoalescedEvents?.() ?? []
    for (const ev of events.length ? events : [e]) {
      appendPoint(a.stroke.points, this.toPoint(ev, a.slot, this.pressureOf(ev, a), a.edge), a.input)
    }
    this.scheduleLive()
  }

  private onUp = (e: PointerEvent): void => {
    const a = this.active
    if (!a || e.pointerId !== a.pointerId) return
    this.active = null
    this.rect = null
    cancelAnimationFrame(this.liveFrame)
    this.liveFrame = 0
    if (this.host.hasPointerCapture(e.pointerId)) this.host.releasePointerCapture(e.pointerId)

    // Una forma sin arrastrar (un clic) no deja nada.
    if (a.shape && !shapeIsVisible(a.stroke.points)) {
      this.clearLive()
      this.onTap?.()
      return
    }
    if (this.onTap && !a.shape && isTap(a.stroke, e.timeStamp - a.startTime)) {
      this.clearLive()
      this.liveEraser = null
      if (a.stroke.tool === 'eraser') {
        // La goma ya borró en vivo (también en la copia): se repinta sin ella.
        a.slot.cache = null
        this.renderInk('sharp')
      }
      this.onTap()
      return
    }
    a.slot.page.strokes.push(a.stroke)
    this.liveEraser = null
    // El trazo completo se pinta de una sola vez, con la transparencia de su herramienta.
    const layered = !!a.slot.page.stickers?.length
    if (a.stroke.tool === 'eraser' || (layered && a.stroke.tool === 'highlighter')) {
      // La goma ya borró en vivo; se repinta entero para que quede exacto. El resaltador sobre
      // una hoja con stickers también: se multiplica solo con la tinta de su tramo, no con el sticker.
      a.slot.cache = null
      this.renderInk('sharp')
    } else this.bake(a.slot, a.stroke)
    this.clearLive()
    this.undoable = { slot: a.slot, stroke: a.stroke }
    this.onChange(a.slot.page)
  }
}

/** Rellena un trazo en mm (el contexto ya viene con la transformación de su hoja), recortado a la hoja. */
function fillStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  path: Path2D,
  withLook: boolean,
  slotX: Mm
): void {
  const look = LOOKS[stroke.tool]
  ctx.save()
  pagePath(ctx, slotX)
  ctx.clip()
  ctx.globalCompositeOperation = stroke.tool === 'eraser' || withLook ? look.composite : 'source-over'
  ctx.globalAlpha = withLook ? look.alpha : 1
  ctx.fillStyle = inkFill(ctx, stroke)
  ctx.fill(path)
  ctx.restore()
}

/** Un toque: corto y sin alejarse más de un milímetro del punto donde se apoyó. */
function isTap(stroke: Stroke, ms: number): boolean {
  if (ms > 350) return false
  const [x0, y0] = stroke.points[0] ?? [0, 0]
  return stroke.points.every(([x, y]) => Math.hypot(x - x0, y - y0) < 1)
}

/** Si una forma tiene algún punto a más de medio mm del primero. */
function shapeIsVisible(pts: readonly InkPoint[]): boolean {
  if (pts.length < 2) return false
  const [x0, y0] = pts[0]
  return pts.some(([x, y]) => Math.abs(x - x0) > 0.5 || Math.abs(y - y0) > 0.5)
}

/** Radio de las esquinas de afuera de cada hoja, en mm (el lado del lomo queda recto). */
export const PAGE_CORNER: Mm = 4

/** Contorno de una hoja en sus mm: redondeada solo en el borde de afuera, como una libreta. */
function pagePath(ctx: CanvasRenderingContext2D, slotX: Mm): void {
  const r = PAGE_CORNER
  ctx.beginPath()
  ctx.roundRect(0, 0, A4.w, A4.h, slotX === 0 ? [r, 0, 0, r] : [0, r, r, 0])
}

function clear(ctx: CanvasRenderingContext2D): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
}
