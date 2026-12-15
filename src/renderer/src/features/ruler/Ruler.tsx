import { useEffect, useReducer, type PointerEvent as RPointerEvent } from 'react'
import { toScreen, toWorld, type Camera } from '../ink/InkEngine'
import { RULER_LEN, RULER_WIDTH, useRuler, type RulerPos } from './rulerState'

interface Props {
  getCamera: () => Camera
  /** Avisa cuando la cámara se mueve (zoom, desplazar, girar), para reubicar la regla. */
  subscribe: (cb: () => void) => () => void
}

/** Margen antes del 0 y después del último centímetro, en mm. */
const PAD = 5
/** Se engancha a múltiplos de 15° si queda a menos de ~1.5°. */
const SNAP_STEP = Math.PI / 12
const SNAP = 0.026

/**
 * La regla sobre la hoja: transparente, con milímetros y centímetros. Se arrastra para
 * moverla y se gira con las perillas de los extremos. La tinta que arranca junto a uno de
 * sus bordes se desliza recta por él (ver `rulerEdge`).
 */
export function Ruler({ getCamera, subscribe }: Props) {
  const [, rerender] = useReducer((x: number) => x + 1, 0)
  const pos = useRuler((s) => s.pos)
  useEffect(() => subscribe(rerender), [subscribe])
  if (!pos) return null

  const cam = getCamera()
  const c = toScreen(cam, pos.x, pos.y)

  type Pt = { x: number; y: number }
  const drag = (e: RPointerEvent, fn: (p: Pt, p0: Pt, start: RulerPos) => RulerPos) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    const el = e.currentTarget as HTMLElement
    try {
      el.setPointerCapture(e.pointerId)
    } catch {
      // El puntero ya no está activo: se arrastra igual, sin captura.
    }
    const host = el.closest('.viewport')!.getBoundingClientRect()
    const toMm = (ev: { clientX: number; clientY: number }): Pt =>
      toWorld(getCamera(), ev.clientX - host.left, ev.clientY - host.top)
    const start = { ...pos }
    const p0 = toMm(e)
    const move = (ev: PointerEvent) => useRuler.setState({ pos: fn(toMm(ev), p0, start) })
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
  }

  const onMoveDown = (e: RPointerEvent) =>
    drag(e, (p, p0, start) => ({ ...start, x: start.x + p.x - p0.x, y: start.y + p.y - p0.y }))

  const onTurnDown = (e: RPointerEvent) =>
    drag(e, (p, p0, start) => {
      const a0 = Math.atan2(p0.y - start.y, p0.x - start.x)
      const a1 = Math.atan2(p.y - start.y, p.x - start.x)
      // El ángulo se engancha como se ve en pantalla (con el giro de la vista).
      const r = getCamera().r
      let screen = start.angle + a1 - a0 + r
      const snap = Math.round(screen / SNAP_STEP) * SNAP_STEP
      if (Math.abs(screen - snap) < SNAP) screen = snap
      return { ...start, angle: screen - r }
    })

  // Ángulo como se ve en pantalla, entre 0° y 179°.
  const deg = (((Math.round(((pos.angle + cam.r) * 180) / Math.PI) % 180) + 180) % 180)

  const ticks: React.ReactNode[] = []
  const cm = Math.floor((RULER_LEN - 2 * PAD) / 10)
  for (let mm = 0; mm <= cm * 10; mm++) {
    const x = PAD + mm
    const h = mm % 10 === 0 ? 5 : mm % 5 === 0 ? 3.5 : 2
    const w = mm % 10 === 0 ? 0.22 : 0.14
    ticks.push(<line key={`t${mm}`} x1={x} x2={x} y1={0} y2={h} strokeWidth={w} />)
    ticks.push(<line key={`b${mm}`} x1={x} x2={x} y1={RULER_WIDTH} y2={RULER_WIDTH - h} strokeWidth={w} />)
    if (mm % 10 === 0) {
      ticks.push(
        <text key={`n${mm}`} x={x} y={8.2} textAnchor="middle">
          {mm / 10}
        </text>
      )
    }
  }

  return (
    <div className="ruler-layer">
      <div
        className="ruler"
        style={{
          left: c.x,
          top: c.y,
          width: RULER_LEN * cam.s,
          height: RULER_WIDTH * cam.s,
          transform: `translate(-50%, -50%) rotate(${pos.angle + cam.r}rad)`
        }}
        onPointerDown={onMoveDown}
      >
        <svg viewBox={`0 0 ${RULER_LEN} ${RULER_WIDTH}`} preserveAspectRatio="none">
          <rect className="ruler-body" x={0} y={0} width={RULER_LEN} height={RULER_WIDTH} rx={1.2} />
          <g className="ruler-ticks">{ticks}</g>
          <text className="ruler-angle" x={RULER_LEN / 2} y={RULER_WIDTH / 2 + 1.6} textAnchor="middle">
            {deg}°
          </text>
        </svg>
        <div className="ruler-knob left" title="Girar la regla" onPointerDown={onTurnDown} />
        <div className="ruler-knob right" title="Girar la regla" onPointerDown={onTurnDown} />
      </div>
    </div>
  )
}
