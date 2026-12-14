import { create } from 'zustand'
import type { Page, VaultPath } from '@shared/types'
import { api, errorMessage } from '../../api'
import { notify } from '../../store/ui'

export type SaveStatus = 'saved' | 'pending' | 'saving' | 'error'

export const useSaveStatus = create<{ status: SaveStatus }>(() => ({ status: 'saved' }))

const DELAY = 700

/** Hojas con cambios sin escribir, por libreta + id de hoja. */
const pending = new Map<string, { notebook: VaultPath; page: Page }>()
let timer: ReturnType<typeof setTimeout> | undefined
let inFlight: Promise<void> = Promise.resolve()

/** Agenda el guardado de una hoja. Varios trazos seguidos se agrupan en una sola escritura. */
export function schedulePageSave(notebook: VaultPath, page: Page): void {
  pending.set(`${notebook}\n${page.id}`, { notebook, page })
  useSaveStatus.setState({ status: 'pending' })
  clearTimeout(timer)
  timer = setTimeout(() => void flushSaves(), DELAY)
}

/** Escribe ya todo lo pendiente. Llamar antes de renombrar, mover o cerrar. */
export function flushSaves(): Promise<void> {
  clearTimeout(timer)
  const batch = [...pending.values()]
  pending.clear()
  if (batch.length === 0) return inFlight
  useSaveStatus.setState({ status: 'saving' })
  inFlight = inFlight
    .then(() => Promise.all(batch.map(({ notebook, page }) => api.notebook.savePage(notebook, page))))
    .then(() => {
      if (pending.size === 0) useSaveStatus.setState({ status: 'saved' })
    })
    .catch((e) => {
      useSaveStatus.setState({ status: 'error' })
      notify(`No se pudo guardar: ${errorMessage(e)}`, 'error')
    })
  return inFlight
}

export const hasPendingSaves = () => pending.size > 0
