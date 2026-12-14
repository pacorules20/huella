import type { HuellaApi } from '@shared/types'

declare global {
  interface Window {
    huella: HuellaApi
  }
}

export const api: HuellaApi = window.huella

/** Los errores de IPC llegan como "Error invoking remote method 'x': Error: mensaje". */
export function errorMessage(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e)
  return msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}
