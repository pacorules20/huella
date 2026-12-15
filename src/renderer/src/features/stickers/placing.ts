import { create } from 'zustand'
import { STICKER_EXTS } from '@shared/types'
import { api, errorMessage } from '../../api'
import { notify } from '../../store/ui'

interface PlacingStore {
  /**
   * Sticker (o foto) que se está ubicando, y dónde aparece (mm del spread; sin `at`, en el
   * centro de la vista).
   */
  placing: { file: string; kind?: 'photo'; at?: { x: number; y: number } } | null
  /** Hay un spread a la vista donde pegarlo. */
  available: boolean
  libraryOpen: boolean
}

export const usePlacing = create<PlacingStore>(() => ({ placing: null, available: false, libraryOpen: false }))

export function startPlacing(file: string, at?: { x: number; y: number }, kind?: 'photo'): void {
  if (!usePlacing.getState().available) {
    notify(kind === 'photo' ? 'Abrí una libreta en una hoja para insertar la foto' : 'Abrí una libreta en una hoja para pegar el sticker')
    return
  }
  usePlacing.setState({ placing: { file, kind, at }, libraryOpen: false })
}

/**
 * Una imagen del portapapeles o arrastrada: entra como foto (una imagen de una sola vez),
 * sin llenar la biblioteca de stickers.
 */
export async function placeImageFile(file: File, at?: { x: number; y: number }): Promise<void> {
  const ext = (file.type.split('/')[1] ?? file.name.split('.').pop() ?? '').toLowerCase().replace('jpeg', 'jpg')
  if (!(STICKER_EXTS as readonly string[]).includes(ext)) {
    notify('Ese archivo no es una imagen que se pueda pegar (PNG, JPG, WebP o GIF)', 'error')
    return
  }
  try {
    const name = await api.photos.save(new Uint8Array(await file.arrayBuffer()), ext)
    startPlacing(name, at, 'photo')
  } catch (e) {
    notify(`No se pudo pegar la imagen: ${errorMessage(e)}`, 'error')
  }
}

/** Elegir una imagen del disco e insertarla como foto. */
export async function insertPhoto(): Promise<void> {
  if (!usePlacing.getState().available) {
    notify('Abrí una libreta en una hoja para insertar una foto')
    return
  }
  try {
    const name = await api.photos.importFile()
    if (name) startPlacing(name, undefined, 'photo')
  } catch (e) {
    notify(`No se pudo insertar la foto: ${errorMessage(e)}`, 'error')
  }
}

/** Sumar una foto ya pegada a la biblioteca, para reusarla como sticker. */
export async function photoToSticker(file: string): Promise<void> {
  try {
    await api.stickers.save(await api.photos.read(file), file.split('.').pop() ?? 'png')
    notify('Agregada a la biblioteca de stickers')
  } catch (e) {
    notify(`No se pudo agregar a la biblioteca: ${errorMessage(e)}`, 'error')
  }
}
