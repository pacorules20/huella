import { create } from 'zustand'
import { STICKER_EXTS } from '@shared/types'
import { api, errorMessage } from '../../api'
import { notify } from '../../store/ui'

interface PlacingStore {
  /** Sticker que se está ubicando, y dónde aparece (mm del spread; sin `at`, en el centro de la vista). */
  placing: { file: string; at?: { x: number; y: number } } | null
  /** Hay un spread a la vista donde pegarlo. */
  available: boolean
  libraryOpen: boolean
}

export const usePlacing = create<PlacingStore>(() => ({ placing: null, available: false, libraryOpen: false }))

export function startPlacing(file: string, at?: { x: number; y: number }): void {
  if (!usePlacing.getState().available) {
    notify('Abrí una libreta en una hoja para pegar el sticker')
    return
  }
  usePlacing.setState({ placing: { file, at }, libraryOpen: false })
}

/** Una imagen del portapapeles o arrastrada: se guarda en la biblioteca y se empieza a ubicar. */
export async function placeImageFile(file: File, at?: { x: number; y: number }): Promise<void> {
  const ext = (file.type.split('/')[1] ?? file.name.split('.').pop() ?? '').toLowerCase().replace('jpeg', 'jpg')
  if (!(STICKER_EXTS as readonly string[]).includes(ext)) {
    notify('Ese archivo no es una imagen que se pueda pegar (PNG, JPG, WebP o GIF)', 'error')
    return
  }
  try {
    const name = await api.stickers.save(new Uint8Array(await file.arrayBuffer()), ext)
    startPlacing(name, at)
  } catch (e) {
    notify(`No se pudo pegar la imagen: ${errorMessage(e)}`, 'error')
  }
}
