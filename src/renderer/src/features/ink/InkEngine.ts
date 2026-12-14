import { A4, type InkPoint, type Mm, type Page, type Stroke, type Tool } from '@shared/types'
import { strokePath } from './geometry'

/** Una hoja dentro del spread, con su desplazamiento horizontal en mm. */
export interface PageSlot {
  page: Page
  x: Mm
}

export interface ToolState {
  tool: Tool
  color: string
  size: Mm
}

interface ActiveStroke {
  pointerId: number
  slot: PageSlot
  stroke: Stroke
  predicted: InkPoint[]
}

/**
 * Motor de tinta, sin React.
 *
 * Dos canvas superpuestos sobre el spread:
 *  - `ink`: la tinta confirmada. Se repinta entero solo al cambiar tamaño o deshacer.
 *  - `live`: el trazo de lapicera en curso. Al soltar, se "hornea" en `ink`.
 *
 * El borrador es un trazo más que se compone con `destination-out` sobre `ink`,
 * así borra por área como una goma, y el modelo sigue siendo append-only.
 */
export class InkEngine {
  private readonly inkCtx: CanvasRenderingContext2D
  private readonly liveCtx: CanvasRenderingContext2D
  private readonly spreadW: Mm
  private scale = 1 // px CSS por mm
  private dpr = 1
  private active: ActiveStroke | null = null
  private frame = 0
  private penSeen = false
  private undoable: { slot: PageSlot; stroke: Stroke } | null = null

  constructor(
    private readonly surface: HTMLElement,
    private readonly inkCanvas: HTMLCanvasElement,
    private readonly liveCanvas: HTMLCanvasElement,
    private readonly slots: PageSlot[],
    private readonly getTool: () => ToolState,
    /** Se llama cada vez que una hoja cambia (trazo nuevo o deshacer), para guardarla. */
    private readonly onChange: (page: Page) => void
  ) {
    this.inkCtx = inkCanvas.getContext('2d')!
    this.liveCtx = liveCanvas.getContext('2d', { desynchronized: true })!
    this.spreadW = Math.max(...slots.map((s) => s.x + A4.w))
  }

  attach(): () => void {
    const s = this.surface
    s.addEventListener('pointerdown', this.onDown)
    s.addEventListener('pointermove', this.onMove)
    s.addEventListener('pointerup', this.onUp)
    s.addEventListener('pointercancel', this.onUp)
    return () => {
      s.removeEventListener('pointerdown', this.onDown)
      s.removeEventListener('pointermove', this.onMove)
      s.removeEventListener('pointerup', this.onUp)
      s.removeEventListener('pointercancel', this.onUp)
      cancelAnimationFrame(this.frame)
    }
  }

  /** Ajusta los canvas al ancho CSS del spread y repinta. */
  resize(cssWidth: number): void {
    this.scale = cssWidth / this.spreadW
    this.dpr = window.devicePixelRatio || 1
    const cssHeight = A4.h * this.scale
    for (const c of [this.inkCanvas, this.liveCanvas]) {
      c.width = Math.round(cssWidth * this.dpr)
      c.height = Math.round(cssHeight * this.dpr)
      c.style.width = `${cssWidth}px`
      c.style.height = `${cssHeight}px`
    }
    this.redrawAll()
  }

  /** Copia de la tinta de cada mitad del spread (izquierda, derecha), para animar el paso de hoja. */
  snapshotHalves(): [HTMLCanvasElement, HTMLCanvasElement] {
    const { width, height } = this.inkCanvas
    const half = Math.floor(width / 2)
    return [0, half].map((sx) => {
      const c = document.createElement('canvas')
      c.width = half
      c.height = height
      c.getContext('2d')!.drawImage(this.inkCanvas, sx, 0, half, height, 0, 0, half, height)
      return c
    }) as [HTMLCanvasElement, HTMLCanvasElement]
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
    this.redrawAll()
    this.onChange(u.slot.page)
  }

  // ── Pintado ─────────────────────────────────────────────

  private redrawAll(): void {
    const ctx = this.inkCtx
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, this.inkCanvas.width, this.inkCanvas.height)
    for (const slot of this.slots) {
      for (const stroke of slot.page.strokes) this.paint(ctx, slot, stroke, stroke.points, true)
    }
    this.clearLive()
  }

  private paint(
    ctx: CanvasRenderingContext2D,
    slot: PageSlot,
    stroke: Stroke,
    points: readonly InkPoint[],
    last: boolean
  ): void {
    if (points.length === 0) return
    const k = this.dpr * this.scale
    ctx.save()
    ctx.setTransform(k, 0, 0, k, slot.x * k, 0)
    ctx.beginPath()
    ctx.rect(0, 0, A4.w, A4.h) // la tinta nunca sale de su hoja
    ctx.clip()
    const look = LOOKS[stroke.tool]
    ctx.globalCompositeOperation = look.composite
    ctx.globalAlpha = look.alpha
    ctx.fillStyle = stroke.tool === 'eraser' ? '#000' : stroke.color
    ctx.fill(strokePath(stroke, points, last))
    ctx.restore()
  }

  private clearLive(): void {
    this.liveCtx.setTransform(1, 0, 0, 1, 0, 0)
    this.liveCtx.clearRect(0, 0, this.liveCanvas.width, this.liveCanvas.height)
  }

  private schedule(): void {
    if (this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      this.renderActive()
    })
  }

  private renderActive(): void {
    const a = this.active
    if (!a) return
    if (a.stroke.tool === 'eraser') {
      // Sin predicción: borrar algo que el usuario no tocó no tiene vuelta atrás.
      this.paint(this.inkCtx, a.slot, a.stroke, a.stroke.points, false)
    } else {
      this.clearLive()
      this.paint(this.liveCtx, a.slot, a.stroke, [...a.stroke.points, ...a.predicted], false)
    }
  }

  // ── Entrada ─────────────────────────────────────────────

  private toSpread(e: PointerEvent): [Mm, Mm] {
    const r = this.surface.getBoundingClientRect()
    return [(e.clientX - r.left) / this.scale, (e.clientY - r.top) / this.scale]
  }

  private toPoint(e: PointerEvent, slot: PageSlot): InkPoint {
    const [x, y] = this.toSpread(e)
    const pressure = e.pointerType === 'pen' ? Math.max(e.pressure, 0.05) : 0.5
    return [round2(x - slot.x), round2(y), round2(pressure)]
  }

  private onDown = (e: PointerEvent): void => {
    if (this.active) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (e.pointerType === 'pen') this.penSeen = true
    // Rechazo de palma: si ya se usó un lápiz, el dedo no dibuja.
    if (e.pointerType === 'touch' && this.penSeen) return

    const [x, y] = this.toSpread(e)
    const slot = this.slots.find((s) => x >= s.x && x <= s.x + A4.w && y >= 0 && y <= A4.h)
    if (!slot) return

    e.preventDefault()
    try {
      // Así el trazo sigue aunque el lápiz salga del spread.
      this.surface.setPointerCapture(e.pointerId)
    } catch {
      // El puntero ya no está activo: se dibuja igual, sin captura.
    }
    const t = this.getTool()
    this.active = {
      pointerId: e.pointerId,
      slot,
      predicted: [],
      stroke: {
        id: crypto.randomUUID(),
        tool: t.tool,
        color: t.color,
        size: t.size,
        points: [this.toPoint(e, slot)],
        simulated: e.pointerType !== 'pen',
        createdAt: Date.now()
      }
    }
    this.schedule()
  }

  private onMove = (e: PointerEvent): void => {
    const a = this.active
    if (!a || e.pointerId !== a.pointerId) return
    const events = e.getCoalescedEvents?.() ?? []
    for (const ev of events.length ? events : [e]) {
      const p = this.toPoint(ev, a.slot)
      const prev = a.stroke.points[a.stroke.points.length - 1]
      if (prev[0] !== p[0] || prev[1] !== p[1]) a.stroke.points.push(p)
    }
    a.predicted = (e.getPredictedEvents?.() ?? []).map((ev) => this.toPoint(ev, a.slot))
    this.schedule()
  }

  private onUp = (e: PointerEvent): void => {
    const a = this.active
    if (!a || e.pointerId !== a.pointerId) return
    this.active = null
    cancelAnimationFrame(this.frame)
    this.frame = 0
    if (this.surface.hasPointerCapture(e.pointerId)) this.surface.releasePointerCapture(e.pointerId)

    a.slot.page.strokes.push(a.stroke)
    this.paint(this.inkCtx, a.slot, a.stroke, a.stroke.points, true)
    this.clearLive()
    this.undoable = { slot: a.slot, stroke: a.stroke }
    this.onChange(a.slot.page)
  }
}

/** Cómo se compone cada herramienta sobre la tinta existente. */
const LOOKS: Record<Tool, { alpha: number; composite: GlobalCompositeOperation }> = {
  pen: { alpha: 1, composite: 'source-over' },
  pencil: { alpha: 0.82, composite: 'source-over' },
  // multiply: el resaltador queda "por debajo" de la tinta, como en papel.
  highlighter: { alpha: 0.45, composite: 'multiply' },
  eraser: { alpha: 1, composite: 'destination-out' }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}
