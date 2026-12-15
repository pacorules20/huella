import { useEffect, useRef, useState } from 'react'
import { Modal } from '../../ui/Modal'
import {
  CURSOR_LABELS,
  mapPressure,
  PEN_BUTTON_LABELS,
  PEN_DEFAULTS,
  setPen,
  usePen,
  type CursorStyle,
  type PenButtonAction,
  type PenSettings
} from '../../store/pen'

/**
 * Ajustes del lápiz, con una zona de prueba: se ve en vivo lo que manda la tableta
 * (presión, inclinación, botones) y cómo queda el trazo con la curva elegida.
 */
export function PenDialog() {
  const open = usePen((s) => s.open)
  if (!open) return null
  return <PenSettingsView />
}

interface Live {
  type: string
  pressure: number
  tiltX: number
  tiltY: number
  buttons: number
}

type Pt = [x: number, y: number, raw: number]

const ACTIONS: PenButtonAction[] = ['pan', 'eraser', 'none']

function PenSettingsView() {
  const s = usePen()
  const close = () => usePen.setState({ open: false })
  const [live, setLive] = useState<Live | null>(null)
  const [penSeen, setPenSeen] = useState(false)
  const [pressureMoved, setPressureMoved] = useState(false)
  const strokes = useRef<Pt[][]>([])
  const padRef = useRef<HTMLCanvasElement>(null)

  // Todo evento de puntero mientras el panel está abierto: así se ve el lápiz aun en el aire.
  useEffect(() => {
    const on = (e: PointerEvent) => {
      if (e.pointerType === 'pen') setPenSeen(true)
      if (e.pointerType === 'pen' && e.pressure > 0 && e.pressure !== 0.5) setPressureMoved(true)
      setLive({ type: e.pointerType, pressure: e.pressure, tiltX: e.tiltX, tiltY: e.tiltY, buttons: e.buttons })
    }
    window.addEventListener('pointermove', on, true)
    window.addEventListener('pointerdown', on, true)
    window.addEventListener('pointerup', on, true)
    return () => {
      window.removeEventListener('pointermove', on, true)
      window.removeEventListener('pointerdown', on, true)
      window.removeEventListener('pointerup', on, true)
    }
  }, [])

  const redraw = () => {
    const c = padRef.current
    if (!c) return
    const dpr = window.devicePixelRatio || 1
    const w = c.clientWidth
    const h = c.clientHeight
    if (c.width !== Math.round(w * dpr)) {
      c.width = Math.round(w * dpr)
      c.height = Math.round(h * dpr)
    }
    const ctx = c.getContext('2d')!
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.fillStyle = '#fbf9f3'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#1f1d1b'
    // Grosor como la lapicera mediana a zoom 100% (unos 6 px en lo más fuerte).
    const MAX_R = 3.2
    for (const pts of strokes.current) {
      for (let i = 0; i < pts.length; i++) {
        const [x, y, raw] = pts[i]
        const r = MAX_R * mapPressure(raw, s)
        const prev = pts[i - 1]
        // Discos cada medio radio, para que el trazo quede continuo.
        const steps = prev ? Math.max(1, Math.ceil(Math.hypot(x - prev[0], y - prev[1]) / Math.max(0.5, r / 2))) : 1
        for (let k = 1; k <= steps; k++) {
          const t = k / steps
          const px = prev ? prev[0] + (x - prev[0]) * t : x
          const py = prev ? prev[1] + (y - prev[1]) * t : y
          const pr = prev ? MAX_R * mapPressure(prev[2] + (raw - prev[2]) * t, s) : r
          ctx.beginPath()
          ctx.arc(px, py, pr, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }
  }

  // Al cambiar la curva, lo ya dibujado se vuelve a pintar con la curva nueva.
  useEffect(redraw, [s.sensitivity, s.minPressure])

  const onPadDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const r = e.currentTarget.getBoundingClientRect()
    strokes.current.push([[e.clientX - r.left, e.clientY - r.top, rawOf(e.nativeEvent)]])
    redraw()
  }
  const onPadMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const r = e.currentTarget.getBoundingClientRect()
    const cur = strokes.current[strokes.current.length - 1]
    const evs = e.nativeEvent.getCoalescedEvents?.() ?? []
    for (const ev of evs.length ? evs : [e.nativeEvent]) cur.push([ev.clientX - r.left, ev.clientY - r.top, rawOf(ev)])
    redraw()
  }
  const clearPad = () => {
    strokes.current = []
    redraw()
  }

  const raw = live?.type === 'pen' ? live.pressure : null
  const status = !penSeen
    ? 'Acercá el lápiz a la tableta para probarlo.'
    : pressureMoved
      ? 'Lápiz detectado, con presión.'
      : 'Lápiz detectado. Apoyalo y apretá más o menos: la presión tendría que cambiar.'

  return (
    <Modal
      title="Lápiz"
      width={640}
      onClose={close}
      footer={
        <>
          <button className="btn" onClick={() => setPen(PEN_DEFAULTS)}>
            Restaurar
          </button>
          <span className="spacer" />
          <button className="btn primary" onClick={close}>
            Listo
          </button>
        </>
      }
    >
      <div className="pen-status">
        <span className={`pen-dot ${penSeen ? (pressureMoved ? 'ok' : 'warn') : ''}`} />
        {status}
      </div>

      <div className="pen-test">
        <canvas
          className="pen-pad"
          ref={padRef}
          onPointerDown={onPadDown}
          onPointerMove={onPadMove}
          onContextMenu={(e) => e.preventDefault()}
        />
        <div className="pen-readout">
          <Curve s={s} raw={raw} />
          <dl>
            <dt>Dispositivo</dt>
            <dd>{live ? TYPE_NAMES[live.type] ?? live.type : '—'}</dd>
            <dt>Presión</dt>
            <dd>
              {raw === null ? '—' : `${Math.round(raw * 100)}% → ${Math.round(mapPressure(raw, s) * 100)}%`}
            </dd>
            <dt>Inclinación</dt>
            <dd>{live?.type === 'pen' ? `${live.tiltX}°, ${live.tiltY}°` : '—'}</dd>
            <dt>Botones</dt>
            <dd>{live ? buttonNames(live) : '—'}</dd>
          </dl>
        </div>
      </div>
      <div className="pen-pad-actions">
        <span className="tpl-hint">Escribí en el recuadro: el trazo se repinta al mover los controles.</span>
        <button className="btn" onClick={clearPad}>
          Borrar prueba
        </button>
      </div>

      <div className="field-row">
        <label className="field" style={{ flex: 1 }}>
          <span>
            Sensibilidad · <b>{sensitivityName(s.sensitivity)}</b>
          </span>
          <input
            type="range"
            className="tpl-range"
            min={-1}
            max={1}
            step={0.05}
            value={s.sensitivity}
            onChange={(e) => setPen({ sensitivity: Number(e.target.value) })}
          />
          <span className="pen-scale">
            <i>Firme</i>
            <i>Suave</i>
          </span>
        </label>
        <label className="field" style={{ flex: 1 }}>
          <span>
            Grosor mínimo · <b>{Math.round(s.minPressure * 100)}%</b>
          </span>
          <input
            type="range"
            className="tpl-range"
            min={0}
            max={0.5}
            step={0.01}
            value={s.minPressure}
            onChange={(e) => setPen({ minPressure: Number(e.target.value) })}
          />
          <span className="pen-scale">
            <i>Apenas apoyado no marca</i>
            <i>Siempre marca</i>
          </span>
        </label>
      </div>

      <ButtonChoice label="Botón de abajo del lápiz" k="lower" value={s.lower} />
      <ButtonChoice label="Botón de arriba del lápiz" k="upper" value={s.upper} />
      <div className="field">
        <span>Puntero sobre la hoja</span>
        <div className="tpl-seg" role="radiogroup">
          {(Object.keys(CURSOR_LABELS) as CursorStyle[]).map((c) => (
            <button
              key={c}
              role="radio"
              aria-checked={s.cursor === c}
              className={s.cursor === c ? 'active' : ''}
              onClick={() => setPen({ cursor: c })}
            >
              {CURSOR_LABELS[c]}
            </button>
          ))}
        </div>
      </div>
      <p className="tpl-hint">La punta de atrás del lápiz (la goma) siempre borra. Estos ajustes se guardan en este equipo.</p>
    </Modal>
  )
}

const TYPE_NAMES: Record<string, string> = { pen: 'Lápiz', mouse: 'Mouse', touch: 'Dedo' }

/** Presión que llega del evento (mouse y dedo no tienen: 0.5 apretando). */
const rawOf = (e: PointerEvent) => (e.pointerType === 'pen' ? e.pressure : 0.5)

function buttonNames(l: Live): string {
  if (l.type !== 'pen') return l.buttons ? 'apretado' : 'ninguno'
  const names: string[] = []
  if (l.buttons & 1) names.push('punta')
  if (l.buttons & 32) names.push('goma')
  if (l.buttons & 2) names.push('botón de abajo')
  if (l.buttons & 4) names.push('botón de arriba')
  return names.length ? names.join(' + ') : 'en el aire'
}

function sensitivityName(v: number): string {
  if (Math.abs(v) < 0.1) return 'normal'
  return v < 0 ? (v < -0.6 ? 'muy firme' : 'firme') : v > 0.6 ? 'muy suave' : 'suave'
}

function ButtonChoice({ label, k, value }: { label: string; k: 'lower' | 'upper'; value: PenButtonAction }) {
  return (
    <div className="field">
      <span>{label}</span>
      <div className="tpl-seg" role="radiogroup">
        {ACTIONS.map((a) => (
          <button
            key={a}
            role="radio"
            aria-checked={value === a}
            className={value === a ? 'active' : ''}
            onClick={() => setPen({ [k]: a } as Partial<PenSettings>)}
          >
            {PEN_BUTTON_LABELS[a]}
          </button>
        ))}
      </div>
    </div>
  )
}

/** La curva de presión: lo que manda la tableta (abajo) contra el grosor que queda (al costado). */
function Curve({ s, raw }: { s: PenSettings; raw: number | null }) {
  const N = 40
  const S = 112
  const pts = Array.from({ length: N + 1 }, (_, i) => {
    const x = i / N
    return `${(x * S).toFixed(1)},${(S - mapPressure(x, s) * S).toFixed(1)}`
  }).join(' ')
  return (
    <svg className="pen-curve" viewBox={`-4 -4 ${S + 8} ${S + 8}`} width={S + 8} height={S + 8}>
      <rect x={0} y={0} width={S} height={S} className="pen-curve-box" />
      <line x1={0} y1={S} x2={S} y2={0} className="pen-curve-diag" />
      <polyline points={pts} className="pen-curve-line" />
      {raw !== null && <circle cx={raw * S} cy={S - mapPressure(raw, s) * S} r={4} className="pen-curve-dot" />}
    </svg>
  )
}
