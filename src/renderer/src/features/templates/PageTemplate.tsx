import { memo, useId, type ReactNode } from 'react'
import { A4, type TemplateRef } from '@shared/types'
import { customArea, customOptions } from '@shared/customTemplate'
import { templateInk, type TemplateInk } from './templates'
import { trackerPrims, type Prim } from './trackers'

interface Props {
  template: TemplateRef
  paperColor: string
  className?: string
}

const W = 0.14 // grosor de línea, mm

/** Fondo de una hoja A4, en SVG con unidades en mm: nítido a cualquier zoom. */
export const PageTemplate = memo(function PageTemplate({ template, paperColor, className = 'page-template' }: Props) {
  // Ids únicos por instancia: dos hojas con la misma plantilla no comparten <pattern>.
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  return (
    <svg className={className} viewBox={`0 0 ${A4.w} ${A4.h}`} preserveAspectRatio="none">
      <rect width={A4.w} height={A4.h} fill={paperColor} />
      {renderTemplate(template, uid, templateInk(paperColor))}
    </svg>
  )
})

function renderTemplate(t: TemplateRef, uid: string, c: TemplateInk): ReactNode {
  const spacing = Number(t.options?.spacing ?? 5)
  switch (t.id) {
    case 'blank':
      return null
    case 'grid':
      return <Grid spacing={spacing} uid={uid} c={c} />
    case 'dots':
      return <Dots spacing={spacing} uid={uid} c={c} />
    case 'lined':
      return <Lined spacing={spacing} c={c} />
    case 'weekly':
      return <Weekly c={c} />
    case 'cornell':
      return <Cornell spacing={spacing} c={c} />
    case 'habits':
    case 'mood':
    case 'monthly':
    case 'review':
      return <Prims list={trackerPrims(t.id)} c={c} />
    case 'custom':
      return <Custom t={t} uid={uid} c={c} />
  }
}

/** Margen para que la trama no toque el borde, como en una libreta real. */
function frame(spacing: number) {
  const mx = (A4.w % spacing) / 2 + spacing
  const my = (A4.h % spacing) / 2 + spacing
  return { mx, my, w: A4.w - 2 * mx, h: A4.h - 2 * my }
}

function Grid({ spacing, uid, c }: { spacing: number; uid: string; c: TemplateInk }) {
  const { mx, my, w, h } = frame(spacing)
  const id = `grid${uid}`
  return (
    <>
      <defs>
        <pattern id={id} x={mx} y={my} width={spacing} height={spacing} patternUnits="userSpaceOnUse">
          <path d={`M ${spacing} 0 L 0 0 0 ${spacing}`} fill="none" stroke={c.line} strokeWidth={W} />
        </pattern>
      </defs>
      <rect x={mx} y={my} width={w} height={h} fill={`url(#${id})`} />
      <rect x={mx} y={my} width={w} height={h} fill="none" stroke={c.line} strokeWidth={W} />
    </>
  )
}

function Dots({ spacing, uid, c }: { spacing: number; uid: string; c: TemplateInk }) {
  const { mx, my, w, h } = frame(spacing)
  const id = `dots${uid}`
  return (
    <>
      <defs>
        <pattern
          id={id}
          x={mx - spacing / 2}
          y={my - spacing / 2}
          width={spacing}
          height={spacing}
          patternUnits="userSpaceOnUse"
        >
          <circle cx={spacing / 2} cy={spacing / 2} r={0.32} fill={c.dot} />
        </pattern>
      </defs>
      <rect x={mx - spacing / 2} y={my - spacing / 2} width={w + spacing} height={h + spacing} fill={`url(#${id})`} />
    </>
  )
}

function hLines(from: number, to: number, spacing: number, x1: number, x2: number, color: string) {
  const lines: ReactNode[] = []
  for (let y = from; y <= to + 0.01; y += spacing) {
    lines.push(<line key={y} x1={x1} x2={x2} y1={y} y2={y} stroke={color} strokeWidth={W} />)
  }
  return lines
}

function Lined({ spacing, c }: { spacing: number; c: TemplateInk }) {
  return (
    <>
      {hLines(28, A4.h - 12, spacing, 0, A4.w, c.line)}
      <line x1={25} x2={25} y1={0} y2={A4.h} stroke={c.margin} strokeWidth={0.25} />
    </>
  )
}

const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']

/** Agenda semanal: una franja por día con la etiqueta al margen, como las libretas de referencia. */
function Weekly({ c }: { c: TemplateInk }) {
  const top = 30
  const bottom = A4.h - 10
  const row = (bottom - top) / DAYS.length
  return (
    <>
      <line x1={12} x2={A4.w - 12} y1={18} y2={18} stroke={c.line} strokeWidth={W} />
      {DAYS.map((d, i) => {
        const y = top + i * row
        return (
          <g key={d}>
            <line x1={0} x2={A4.w} y1={y} y2={y} stroke={c.line} strokeWidth={W * 1.4} />
            <text
              x={4}
              y={y + row - 3}
              fontSize={3}
              fill={c.label}
              fontFamily="system-ui, sans-serif"
              letterSpacing={0.3}
            >
              {d}
            </text>
          </g>
        )
      })}
      <line x1={0} x2={A4.w} y1={bottom} y2={bottom} stroke={c.line} strokeWidth={W * 1.4} />
    </>
  )
}

/** Cornell: columna de claves a la izquierda, notas a la derecha y resumen abajo. */
function Cornell({ spacing, c }: { spacing: number; c: TemplateInk }) {
  const header = 28
  const summary = A4.h - 60
  const cue = 62
  return (
    <>
      <line x1={0} x2={A4.w} y1={header} y2={header} stroke={c.line} strokeWidth={W * 2} />
      <line x1={cue} x2={cue} y1={header} y2={summary} stroke={c.line} strokeWidth={W * 2} />
      <line x1={0} x2={A4.w} y1={summary} y2={summary} stroke={c.line} strokeWidth={W * 2} />
      {hLines(header + spacing, summary - spacing / 2, spacing, cue + 4, A4.w - 10, c.lineSoft)}
    </>
  )
}

/** Plantilla propia: trama dentro de los márgenes, más margen vertical y encabezado. */
function Custom({ t, uid, c }: { t: TemplateRef; uid: string; c: TemplateInk }) {
  const o = customOptions(t)
  const { x0, y0, x1, y1 } = customArea(o)
  const s = o.spacing
  const id = `custom${uid}`
  const w = x1 - x0
  const h = y1 - y0
  return (
    <>
      {o.pattern === 'grid' && w > 0 && h > 0 && (
        <>
          <defs>
            <pattern id={id} x={x0} y={y0} width={s} height={s} patternUnits="userSpaceOnUse">
              <path d={`M ${s} 0 L 0 0 0 ${s}`} fill="none" stroke={c.line} strokeWidth={W} />
            </pattern>
          </defs>
          <rect x={x0} y={y0} width={w} height={h} fill={`url(#${id})`} />
          <rect x={x0} y={y0} width={w} height={h} fill="none" stroke={c.line} strokeWidth={W} />
        </>
      )}
      {o.pattern === 'dots' && (
        <>
          <defs>
            <pattern id={id} x={x0 - s / 2} y={y0 - s / 2} width={s} height={s} patternUnits="userSpaceOnUse">
              <circle cx={s / 2} cy={s / 2} r={0.32} fill={c.dot} />
            </pattern>
          </defs>
          <rect x={x0 - s / 2} y={y0 - s / 2} width={w + s} height={h + s} fill={`url(#${id})`} />
        </>
      )}
      {o.pattern === 'lines' && hLines(y0 + s, y1, s, x0, x1, c.line)}
      {o.header > 0 && <line x1={0} x2={A4.w} y1={o.header} y2={o.header} stroke={c.line} strokeWidth={W * 2} />}
      {o.marginLine > 0 && (
        <line x1={o.marginLine} x2={o.marginLine} y1={0} y2={A4.h} stroke={c.margin} strokeWidth={0.25} />
      )}
    </>
  )
}

/** Plantillas descritas como primitivas (hábitos, ánimo). */
function Prims({ list, c }: { list: Prim[]; c: TemplateInk }) {
  return (
    <>
      {list.map((p, i) => {
        switch (p.t) {
          case 'line':
            return <line key={i} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} stroke={c[p.color]} strokeWidth={W * p.w} />
          case 'circle':
            return <circle key={i} cx={p.cx} cy={p.cy} r={p.r} fill="none" stroke={c[p.color]} strokeWidth={W * p.w} />
          case 'quad':
            return (
              <path
                key={i}
                d={`M ${p.x1} ${p.y1} Q ${p.cx} ${p.cy} ${p.x2} ${p.y2}`}
                fill="none"
                stroke={c[p.color]}
                strokeWidth={W * p.w}
                strokeLinecap="round"
              />
            )
          case 'poly':
            return (
              <polygon
                key={i}
                points={p.pts.join(' ')}
                fill="none"
                stroke={c[p.color]}
                strokeWidth={W * p.w}
                strokeLinejoin="round"
              />
            )
          case 'dot':
            return <circle key={i} cx={p.x} cy={p.y} r={p.r} fill={c[p.color]} />
          case 'text':
            return (
              <text
                key={i}
                x={p.x}
                y={p.y}
                fontSize={p.size}
                fill={c.label}
                fontFamily="system-ui, sans-serif"
                textAnchor={p.anchor}
                transform={p.rot ? `rotate(${p.rot} ${p.x} ${p.y})` : undefined}
              >
                {p.s}
              </text>
            )
        }
      })}
    </>
  )
}
