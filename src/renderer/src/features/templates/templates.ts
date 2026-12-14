import type { TemplateId, TemplateRef } from '@shared/types'

export const TEMPLATES: { id: TemplateId; name: string; ref: TemplateRef }[] = [
  { id: 'blank', name: 'Lisa', ref: { id: 'blank' } },
  { id: 'grid', name: 'Cuadriculada', ref: { id: 'grid', options: { spacing: 5 } } },
  { id: 'lined', name: 'Rayada', ref: { id: 'lined', options: { spacing: 7 } } },
  { id: 'dots', name: 'Punteada', ref: { id: 'dots', options: { spacing: 5 } } },
  { id: 'weekly', name: 'Agenda semanal', ref: { id: 'weekly' } },
  { id: 'cornell', name: 'Cornell', ref: { id: 'cornell', options: { spacing: 8 } } }
]

export function templateName(id: TemplateId): string {
  return TEMPLATES.find((t) => t.id === id)?.name ?? id
}

export const PAPER_COLORS = [
  { name: 'Crema', value: '#fbf9f3' },
  { name: 'Blanco', value: '#ffffff' },
  { name: 'Gris claro', value: '#eeeeec' }
] as const
