import { create } from 'zustand'
import type { CustomTemplate } from '@shared/types'
import { api, errorMessage } from '../api'
import { notify } from './ui'

/** Plantillas propias del vault abierto (se recargan al abrir otro). */
export const useTemplates = create<{ list: CustomTemplate[] }>(() => ({ list: [] }))

export async function loadTemplates(): Promise<void> {
  try {
    useTemplates.setState({ list: await api.templates.list() })
  } catch (e) {
    useTemplates.setState({ list: [] })
    notify(`No se pudieron leer las plantillas: ${errorMessage(e)}`, 'error')
  }
}

export async function saveTemplate(t: CustomTemplate): Promise<CustomTemplate> {
  const saved = await api.templates.save(t)
  await loadTemplates()
  return saved
}

export async function removeTemplate(id: string): Promise<void> {
  await api.templates.remove(id)
  await loadTemplates()
}
