/** Todas las coordenadas están en milímetros, con origen arriba a la izquierda de la hoja. */
export type Mm = number

export const A4 = { w: 210, h: 297 } as const

export type Tool = 'pen' | 'pencil' | 'marker' | 'highlighter' | 'eraser' | 'text'

/** [x, y, presión 0..1] */
export type InkPoint = [x: Mm, y: Mm, pressure: number]

export interface Stroke {
  id: string
  tool: Tool
  color: string
  /** Diámetro base, en mm. */
  size: Mm
  points: InkPoint[]
  /**
   * Solo con `tool: 'text'`: lo escrito con el teclado (`\n` entre líneas). `points[0]` es la
   * esquina de arriba a la izquierda y `size` el tamaño de la letra (ver `ink/text.ts`).
   */
  text?: string
  /** Si el trazo vino de un dispositivo sin presión real (mouse, dedo). */
  simulated: boolean
  createdAt: number
}

export type TemplateId = 'blank' | 'grid' | 'lined' | 'dots' | 'weekly' | 'cornell' | 'habits' | 'mood' | 'monthly' | 'review' | 'custom'

export interface TemplateRef {
  id: TemplateId
  /** En `custom`, todos los parámetros de la plantilla (ver `shared/customTemplate.ts`). */
  options?: Record<string, number | string | boolean>
}

/**
 * Plantilla armada por el usuario, guardada en la biblioteca del vault
 * (`.huella/templates.json`). Cada hoja que la usa guarda una copia completa de los
 * parámetros: borrarla o cambiarla en la biblioteca no toca las hojas ya hechas.
 */
export interface CustomTemplate {
  id: string
  name: string
  ref: TemplateRef
}

/**
 * Imagen pegada en la hoja. Mientras se coloca se puede mover, rotar y escalar;
 * una vez pegada queda fija: solo se puede arrancar entera.
 *  - Sticker: sale de la biblioteca del vault (`stickers/`), para reusar en cualquier libreta.
 *  - Foto (`kind: 'photo'`): una imagen suelta, de una sola vez (`.huella/photos/`), que
 *    se ve como una foto impresa, con borde blanco. No aparece en la biblioteca.
 */
export interface Sticker {
  id: string
  kind?: 'photo'
  /** Nombre del archivo en `stickers/` (o en `.huella/photos/`, si es una foto). */
  file: string
  /** Centro, en mm de la hoja. */
  x: Mm
  y: Mm
  w: Mm
  h: Mm
  /** Radianes. */
  rotation: number
  createdAt: number
}

export interface Page {
  version: 1
  id: string
  size: { w: 210; h: 297 }
  template: TemplateRef
  paperColor: string
  /** Solo se agregan trazos: el orden es el orden de pintado. */
  strokes: Stroke[]
  /** Se dibujan sobre el papel, debajo de la tinta. */
  stickers?: Sticker[]
}

export interface Notebook {
  version: 1
  id: string
  title: string
  cover: {
    color: string
    /** Imagen de la tapa: `photo:<archivo>` de `.huella/photos/` (las tapas viejas, un archivo de `stickers/`, se migran al abrir el vault). El color queda para el interior. */
    image?: string
    /** Stickers pegados en la tapa, en mm de la tapa (mismo tamaño que una hoja). */
    stickers?: Sticker[]
  }
  defaultTemplate: TemplateRef
  paperColor: string
  /** Ids de hoja, en orden. */
  pages: string[]
  createdAt: string
  updatedAt: string
}

export interface NewNotebookOptions {
  title: string
  coverColor: string
  /** Imagen elegida para la tapa, ya guardada en la biblioteca. */
  coverImage?: string
  template: TemplateRef
  paperColor: string
  /** Cantidad de hojas con la que nace la libreta. */
  pageCount: number
}

/** Rutas relativas a la raíz del vault, separadas con "/". "" es la raíz. */
export type VaultPath = string

export type TreeNode =
  | { kind: 'folder'; name: string; path: VaultPath; children: TreeNode[] }
  | {
      kind: 'notebook'
      name: string
      path: VaultPath
      coverColor: string
      /** Imagen de la tapa (archivo de la biblioteca), si tiene. */
      coverImage?: string
      pageCount: number
    }

export interface VaultInfo {
  root: string
  name: string
}

/** API que el preload expone en `window.huella`. Todo acceso a disco pasa por acá. */
export interface HuellaApi {
  vault: {
    recent(): Promise<string[]>
    pick(): Promise<string | null>
    open(root: string): Promise<VaultInfo>
    close(): Promise<void>
    tree(): Promise<TreeNode>
    onTreeChanged(cb: () => void): () => void
  }
  entries: {
    createFolder(parent: VaultPath, name: string): Promise<VaultPath>
    createNotebook(parent: VaultPath, opts: NewNotebookOptions): Promise<VaultPath>
    rename(path: VaultPath, newName: string): Promise<VaultPath>
    move(path: VaultPath, newParent: VaultPath): Promise<VaultPath>
    trash(path: VaultPath): Promise<void>
  }
  notebook: {
    load(path: VaultPath): Promise<Notebook>
    save(path: VaultPath, notebook: Notebook): Promise<void>
    /** `null` si la hoja nunca se escribió (todavía no tiene archivo). */
    loadPage(path: VaultPath, pageId: string): Promise<Page | null>
    savePage(path: VaultPath, page: Page): Promise<void>
    deletePage(path: VaultPath, pageId: string): Promise<void>
  }
  stickers: {
    /** Nombres de archivo de la biblioteca del vault (`stickers/`). */
    list(): Promise<string[]>
    read(file: string): Promise<Uint8Array>
    /** Guarda una imagen en la biblioteca (sin duplicar) y devuelve su nombre. */
    save(bytes: Uint8Array, ext: string): Promise<string>
    /** Elegir imágenes del disco y sumarlas a la biblioteca. */
    importFiles(): Promise<string[]>
  }
  photos: {
    read(file: string): Promise<Uint8Array>
    /** Guarda una foto (sin duplicar) y devuelve su nombre. */
    save(bytes: Uint8Array, ext: string): Promise<string>
    /** Elegir una imagen del disco para insertarla como foto; `null` si se canceló. */
    importFile(): Promise<string | null>
  }
  templates: {
    /** Plantillas propias del vault. */
    list(): Promise<CustomTemplate[]>
    /** Agrega o reemplaza (por id) y devuelve la plantilla como quedó guardada. */
    save(t: CustomTemplate): Promise<CustomTemplate>
    remove(id: string): Promise<void>
  }
  exporter: {
    /** Pide dónde guardar y escribe el archivo. Devuelve la ruta, o `null` si se canceló. */
    saveFile(bytes: Uint8Array, suggestedName: string): Promise<string | null>
    /** Imprime a PDF un documento HTML (hojas en SVG) en una ventana oculta. */
    savePdf(html: string, suggestedName: string): Promise<string | null>
  }
}

export const STICKER_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif'] as const

export const NOTEBOOK_EXT = '.huella'

/**
 * Caras de la tapa donde también se escribe. Se guardan como hojas (`pages/<id>.json`),
 * con el color de la tapa como papel y sin plantilla; no cuentan en `Notebook.pages`.
 *  - `front`: la tapa por fuera (la tinta va encima de la imagen y los stickers).
 *  - `inside`: el interior de la tapa (a la izquierda de la hoja 1).
 *  - `back`: la contratapa por dentro (después de la última hoja).
 */
export const COVER_PAGES = { front: 'cover-front', inside: 'cover-inside', back: 'cover-back' } as const

export const COVER_PAGE_IDS: readonly string[] = Object.values(COVER_PAGES)
