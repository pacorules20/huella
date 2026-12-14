import { useId, type ReactNode } from 'react'
import { A4, type TemplateRef } from '@shared/types'

interface Props {
  template: TemplateRef
  paperColor: string
  className?: string
}

const LINE = '#b9c7d3'
const MARGIN_LINE = '#e3a7a7'
const LABEL = '#9aa7b3'
const W = 0.14 // grosor de línea, mm

/** Fondo de una hoja A4, en SVG con unidades en mm: nítido a cualquier zoom. */
export function PageTemplate({ template, paperColor, className = 'page-template' }: Props) {
  // Ids únicos por instancia: dos hojas con la misma plantilla no comparten <pattern>.
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "")
  return (
    <svg className={className} viewBox={`0 0 ${A4.w} ${A4.h}`} preserveAspectRatio="none">
      <rect width={A4.w} height={A4.h} fill={paperColor} />
      {renderTemplate(template, uid)}
    </svg>
  )
}

function renderTemplate(t: TemplateRef, uid: string): ReactNode {
  const spacing = Number(t.options?.spacing ?? 5)
  switch (t.id) {
    case 'blank':
      return null
    case 'grid':
      return <Grid spacing={spacing} uid={uid} />
    case 'dots':
      return <Dots spacing={spacing} uid={uid} />
    case 'lined':
      return <Lined spacing={spacing} />
    case 'weekly':
      return <Weekly />
    case 'cornell':
      return <Cornell spacing={spacing} />
  }
}

/** Margen para que la trama no toque el borde, como en una libreta real. */
function frame(spacing: number) {
  const mx = (A4.w % spacing) / 2 + spacing
  const my = (A4.h % spacing) / 2 + spacing
  return { mx, my, w: A4.w - 2 * mx, h: A4.h - 2 * my }
}

function Grid({ spacing, uid }: { spacing: number; uid: string }) {
  const { mx, my, w, h } = frame(spacing)
  const id = `grid${uid}`
  return (
    <>
      <defs>
        <pattern id={id} x={mx} y={my} width={spacing} height={spacing} patternUnits="userSpaceOnUse">
          <path d={`M ${spacing} 0 L 0 0 0 ${spacing}`} fill="none" stroke={LINE} strokeWidth={W} />
        </pattern>
      </defs>
      <rect x={mx} y={my} width={w} height={h} fill={`url(#${id})`} />
      <rect x={mx} y={my} width={w} height={h} fill="none" stroke={LINE} strokeWidth={W} />
    </>
  )
}

function Dots({ spacing, uid }: { spacing: number; uid: string }) {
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
          <circle cx={spacing / 2} cy={spacing / 2} r={0.32} fill="#9fb0bf" />
        </pattern>
      </defs>
      <rect x={mx - spacing / 2} y={my - spacing / 2} width={w + spacing} height={h + spacing} fill={`url(#${id})`} />
    </>
  )
}

function hLines(from: number, to: number, spacing: number, x1: number, x2: number, color = LINE) {
  const lines: ReactNode[] = []
  for (let y = from; y <= to + 0.01; y += spacing) {
    lines.push(<line key={y} x1={x1} x2={x2} y1={y} y2={y} stroke={color} strokeWidth={W} />)
  }
  return lines
}

function Lined({ spacing }: { spacing: number }) {
  return (
    <>
      {hLines(28, A4.h - 12, spacing, 0, A4.w)}
      <line x1={25} x2={25} y1={0} y2={A4.h} stroke={MARGIN_LINE} strokeWidth={0.25} />
    </>
  )
}

const DAYS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']

/** Agenda semanal: una franja por día con la etiqueta al margen, como las libretas de referencia. */
function Weekly() {
  const top = 30
  const bottom = A4.h - 10
  const row = (bottom - top) / DAYS.length
  return (
    <>
      <line x1={12} x2={A4.w - 12} y1={18} y2={18} stroke={LINE} strokeWidth={W} />
      {DAYS.map((d, i) => {
        const y = top + i * row
        return (
          <g key={d}>
            <line x1={0} x2={A4.w} y1={y} y2={y} stroke={LINE} strokeWidth={W * 1.4} />
            <text x={4} y={y + row - 3} fontSize={3} fill={LABEL} fontFamily="system-ui, sans-serif" letterSpacing={0.3}>
              {d}
            </text>
          </g>
        )
      })}
      <line x1={0} x2={A4.w} y1={bottom} y2={bottom} stroke={LINE} strokeWidth={W * 1.4} />
    </>
  )
}

/** Cornell: columna de claves a la izquierda, notas a la derecha y resumen abajo. */
function Cornell({ spacing }: { spacing: number }) {
  const header = 28
  const summary = A4.h - 60
  const cue = 62
  return (
    <>
      <line x1={0} x2={A4.w} y1={header} y2={header} stroke={LINE} strokeWidth={W * 2} />
      <line x1={cue} x2={cue} y1={header} y2={summary} stroke={LINE} strokeWidth={W * 2} />
      <line x1={0} x2={A4.w} y1={summary} y2={summary} stroke={LINE} strokeWidth={W * 2} />
      {hLines(header + spacing, summary - spacing / 2, spacing, cue + 4, A4.w - 10, '#d3dce4')}
    </>
  )
}
