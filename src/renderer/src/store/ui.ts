import { create } from 'zustand'
import type { ReactNode } from 'react'
import type { CustomTemplate, NewNotebookOptions, VaultPath } from '@shared/types'

// ── Avisos ─────────────────────────────────────────────

interface Toast {
  id: number
  message: string
  kind: 'info' | 'error'
}

export const useToasts = create<{ toasts: Toast[] }>(() => ({ toasts: [] }))

let toastId = 0
export function notify(message: string, kind: Toast['kind'] = 'info'): void {
  const id = ++toastId
  useToasts.setState((s) => ({ toasts: [...s.toasts, { id, message, kind }] }))
  setTimeout(() => useToasts.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 4500)
}

// ── Diálogos (basados en promesas) ─────────────────────

export type Dialog =
  | { kind: 'prompt'; title: string; value: string; confirmLabel: string; resolve: (v: string | null) => void }
  | {
      kind: 'confirm'
      title: string
      message: string
      confirmLabel: string
      danger: boolean
      resolve: (v: boolean) => void
    }
  | { kind: 'newNotebook'; parent: VaultPath; resolve: (v: NewNotebookOptions | null) => void }
  | {
      kind: 'template'
      /** Plantilla de partida (una de la biblioteca si se está editando). */
      initial: CustomTemplate
      editing: boolean
      paperColor: string
      resolve: (v: CustomTemplate | null) => void
    }

export const useDialog = create<{ dialog: Dialog | null }>(() => ({ dialog: null }))

function show<T>(make: (resolve: (v: T) => void) => Dialog): Promise<T> {
  return new Promise((resolve) => {
    useDialog.setState({
      dialog: make((v) => {
        useDialog.setState({ dialog: null })
        resolve(v)
      })
    })
  })
}

export const askText = (title: string, value = '', confirmLabel = 'Aceptar') =>
  show<string | null>((resolve) => ({ kind: 'prompt', title, value, confirmLabel, resolve }))

export const askConfirm = (title: string, message: string, confirmLabel = 'Aceptar', danger = false) =>
  show<boolean>((resolve) => ({ kind: 'confirm', title, message, confirmLabel, danger, resolve }))

export const askNewNotebook = (parent: VaultPath) =>
  show<NewNotebookOptions | null>((resolve) => ({ kind: 'newNotebook', parent, resolve }))

/** Armar (o editar) una plantilla propia. Devuelve la plantilla ya guardada, o `null`. */
export const askTemplate = (initial: CustomTemplate, editing: boolean, paperColor: string) =>
  show<CustomTemplate | null>((resolve) => ({ kind: 'template', initial, editing, paperColor, resolve }))

// ── Menú contextual ────────────────────────────────────

export type MenuItem =
  | { label: string; icon?: ReactNode; danger?: boolean; disabled?: boolean; onClick: () => void }
  | 'separator'

export const useMenu = create<{ menu: { x: number; y: number; items: MenuItem[] } | null }>(() => ({ menu: null }))

export function openMenu(e: { clientX: number; clientY: number; preventDefault(): void }, items: MenuItem[]): void {
  e.preventDefault()
  useMenu.setState({ menu: { x: e.clientX, y: e.clientY, items } })
}
