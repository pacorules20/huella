import type { TemplateId, TemplateRef } from '@shared/types'
import { A4 } from '@shared/types'
import { customOptions, customRef, DEFAULT_CUSTOM, type CustomOptions } from '@shared/customTemplate'

export const TEMPLATES: { id: TemplateId; name: string; ref: TemplateRef }[] = [
  { id: 'blank', name: 'Lisa', ref: { id: 'blank' } },
  { id: 'grid', name: 'Cuadriculada', ref: { id: 'grid', options: { spacing: 5 } } },
  { id: 'lined', name: 'Rayada', ref: { id: 'lined', options: { spacing: 7 } } },
  { id: 'dots', name: 'Punteada', ref: { id: 'dots', options: { spacing: 5 } } },
  { id: 'weekly', name: 'Agenda semanal', ref: { id: 'weekly' } },
  { id: 'cornell', name: 'Cornell', ref: { id: 'cornell', options: { spacing: 8 } } },
  { id: 'habits', name: 'Hábitos (mensual)', ref: { id: 'habits' } },
  { id: 'mood', name: 'Ánimo (mensual)', ref: { id: 'mood' } },
  { id: 'monthly', name: 'Agenda mensual', ref: { id: 'monthly' } },
  { id: 'review', name: 'Reseña', ref: { id: 'review' } }
]

export function templateName(t: TemplateRef): string {
  if (t.id === 'custom') return customOptions(t).name
  return TEMPLATES.find((x) => x.id === t.id)?.name ?? t.id
}

/**
 * Punto de partida para una plantilla nueva: la de la hoja actual llevada a parámetros
 * propios (así "basarse en esta" sale parecida), o una rayada por defecto.
 */
export function startingRef(t: TemplateRef): TemplateRef {
  const s = Number(t.options?.spacing ?? 5)
  const framed = (pattern: CustomOptions['pattern']): CustomOptions => {
    const mx = (A4.w % s) / 2 + s
    const my = (A4.h % s) / 2 + s
    return { ...DEFAULT_CUSTOM, pattern, spacing: s, mt: my, mb: my, ml: mx, mr: mx, marginLine: 0 }
  }
  switch (t.id) {
    case 'custom':
      return customRef({ ...customOptions(t), tpl: '' })
    case 'grid':
      return customRef(framed('grid'))
    case 'dots':
      return customRef(framed('dots'))
    case 'lined':
      return customRef({ ...DEFAULT_CUSTOM, spacing: s, mt: 28 - s, mb: 12, ml: 0, mr: 0, marginLine: 25 })
    default:
      return customRef(DEFAULT_CUSTOM)
  }
}

export const PAPER_COLORS = [
  { name: 'Crema', value: '#fbf9f3' },
  { name: 'Blanco', value: '#ffffff' },
  { name: 'Gris claro', value: '#eeeeec' },
  { name: 'Amarillo', value: '#fbf1c7' },
  { name: 'Rosa', value: '#f8e4e4' },
  { name: 'Celeste', value: '#e2edf6' },
  { name: 'Menta', value: '#e2f0e3' },
  { name: 'Kraft', value: '#d8c3a0' },
  { name: 'Gris oscuro', value: '#3a3b3e' },
  { name: 'Azul noche', value: '#1e2836' },
  { name: 'Negro', value: '#18181a' }
] as const

export function paperName(value: string): string {
  return PAPER_COLORS.find((p) => p.value === value)?.name ?? value
}

/** Si el papel es oscuro (la trama y la tinta por defecto tienen que ir claras). */
export function isDarkPaper(color: string): boolean {
  const m = /^#?([0-9a-f]{6})$/i.exec(color.trim())
  if (!m) return false
  const n = parseInt(m[1], 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.25
}

/** Colores de la trama de las plantillas: grises azulados en papel claro, más claros en papel oscuro. */
export interface TemplateInk {
  line: string
  lineSoft: string
  margin: string
  dot: string
  label: string
}

const LIGHT_INK: TemplateInk = {
  line: '#b9c7d3',
  lineSoft: '#d3dce4',
  margin: '#e3a7a7',
  dot: '#9fb0bf',
  label: '#9aa7b3'
}
const DARK_INK: TemplateInk = {
  line: '#56606c',
  lineSoft: '#444c56',
  margin: '#8c5254',
  dot: '#6c7783',
  label: '#7b8692'
}

export function templateInk(paperColor: string): TemplateInk {
  return isDarkPaper(paperColor) ? DARK_INK : LIGHT_INK
}
