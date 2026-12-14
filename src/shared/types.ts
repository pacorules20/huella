/** Todas las coordenadas están en milímetros, con origen arriba a la izquierda de la hoja. */
export type Mm = number

export const A4 = { w: 210, h: 297 } as const

export type Tool = 'pen' | 'pencil' | 'highlighter' | 'eraser'

/** [x, y, presión 0..1] */
export type InkPoint = [x: Mm, y: Mm, pressure: number]

export interface Stroke {
  id: string
  tool: Tool
  color: string
  /** Diámetro base, en mm. */
  size: Mm
  points: InkPoint[]
  /** Si el trazo vino de un dispositivo sin presión real (mouse, dedo). */
  simulated: boolean
  createdAt: number
}

export type TemplateId = 'blank' | 'grid' | 'lined' | 'dots' | 'weekly' | 'cornell'

export interface TemplateRef {
  id: TemplateId
  options?: Record<string, number | string | boolean>
}

export interface Page {
  version: 1
  id: string
  size: { w: 210; h: 297 }
  template: TemplateRef
  paperColor: string
  /** Solo se agregan trazos: el orden es el orden de pintado. */
  strokes: Stroke[]
}

export interface Notebook {
  version: 1
  id: string
  title: string
  cover: { color: string }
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
  template: TemplateRef
  paperColor: string
  /** Cantidad de hojas con la que nace la libreta. */
  pageCount: number
}

/** Rutas relativas a la raíz del vault, separadas con "/". "" es la raíz. */
export type VaultPath = string

export type TreeNode =
  | { kind: 'folder'; name: string; path: VaultPath; children: TreeNode[] }
  | { kind: 'notebook'; name: string; path: VaultPath; coverColor: string }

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
}

export const NOTEBOOK_EXT = '.huella'
