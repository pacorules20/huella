import { create } from 'zustand'
import { useEffect, useRef } from 'react'

/**
 * Comandos: cada acción de la app con nombre, para la paleta (Ctrl+P) y los atajos.
 *
 * Los comandos globales se registran al arrancar; los de la libreta, mientras está abierta
 * (cada vista registra los suyos y los saca al cerrarse). Un único escucha de teclado
 * busca el atajo y corre el comando: así los atajos se pueden cambiar en un solo lugar.
 */
export interface CommandInfo {
  id: string
  name: string
  /** Para agrupar en la lista de atajos. */
  group: string
  /** Atajos por defecto, como `Mod+N`, `Mod+Shift+B`, `ArrowRight`, `P`. `Mod` es Ctrl (Cmd en macOS). */
  keys?: string[]
  /** Atajo que se repite manteniendo la tecla apretada (pasar de hoja). */
  repeat?: boolean
}

/** Lo que hace un comando; lo aporta la parte de la app que lo sabe hacer, mientras esté a la vista. */
export interface Handler {
  id: CommandId
  run: () => void
  /** En false no aparece en la paleta y su atajo no hace nada. */
  enabled?: () => boolean
}

/** Todos los comandos de la app, en el orden en que se listan. */
export const COMMANDS = [
  {
    id: 'app.palette',
    name: 'Abrir la paleta de comandos',
    group: 'General',
    keys: ['Mod+P']
  },
  {
    id: 'app.shortcuts',
    name: 'Configurar atajos de teclado',
    group: 'General',
    keys: ['Mod+,']
  },
  { id: 'vault.switch', name: 'Cambiar de vault', group: 'General' },
  { id: 'app.pen', name: 'Configurar el lápiz (tableta)', group: 'General' },
  {
    id: 'notebook.new',
    name: 'Nueva libreta',
    group: 'Libretas',
    keys: ['Mod+N']
  },
  { id: 'folder.new', name: 'Nueva carpeta', group: 'Libretas' },
  {
    id: 'tab.close',
    name: 'Cerrar la pestaña',
    group: 'Libretas',
    keys: ['Mod+W']
  },
  {
    id: 'tab.next',
    name: 'Pestaña siguiente',
    group: 'Libretas',
    keys: ['Mod+Tab']
  },
  {
    id: 'tab.prev',
    name: 'Pestaña anterior',
    group: 'Libretas',
    keys: ['Mod+Shift+Tab']
  },
  {
    id: 'page.next',
    name: 'Hoja siguiente',
    group: 'Hojas',
    keys: ['ArrowRight', 'PageDown'],
    repeat: true
  },
  {
    id: 'page.prev',
    name: 'Hoja anterior',
    group: 'Hojas',
    keys: ['ArrowLeft', 'PageUp'],
    repeat: true
  },
  { id: 'page.cover', name: 'Ir a la tapa', group: 'Hojas', keys: ['Home'] },
  {
    id: 'page.last',
    name: 'Ir a la última hoja',
    group: 'Hojas',
    keys: ['End']
  },
  {
    id: 'page.insert',
    name: 'Insertar una hoja después de la actual',
    group: 'Hojas'
  },
  { id: 'view.both', name: 'Ver las dos hojas', group: 'Vista' },
  { id: 'view.left', name: 'Ver solo la hoja izquierda', group: 'Vista' },
  { id: 'view.right', name: 'Ver solo la hoja derecha', group: 'Vista' },
  {
    id: 'zoom.in',
    name: 'Acercar',
    group: 'Vista',
    keys: ['Mod+=', 'Mod++'],
    repeat: true
  },
  {
    id: 'zoom.out',
    name: 'Alejar',
    group: 'Vista',
    keys: ['Mod+-'],
    repeat: true
  },
  {
    id: 'zoom.fit',
    name: 'Ajustar a la ventana',
    group: 'Vista',
    keys: ['Mod+0']
  },
  {
    id: 'view.rotate.ccw',
    name: 'Girar la hoja a la izquierda',
    group: 'Vista',
    keys: ['Alt+ArrowLeft'],
    repeat: true
  },
  {
    id: 'view.rotate.cw',
    name: 'Girar la hoja a la derecha',
    group: 'Vista',
    keys: ['Alt+ArrowRight'],
    repeat: true
  },
  {
    id: 'view.rotate.reset',
    name: 'Enderezar la hoja',
    group: 'Vista',
    keys: ['Alt+0']
  },
  {
    id: 'view.explorer',
    name: 'Mostrar u ocultar el explorador',
    group: 'Vista',
    keys: ['Mod+B']
  },
  {
    id: 'view.pages',
    name: 'Mostrar u ocultar las miniaturas de hojas',
    group: 'Vista',
    keys: ['Mod+Shift+B']
  },
  { id: 'view.theme', name: 'Cambiar entre tema día y noche', group: 'Vista' },
  { id: 'tool.pen', name: 'Lapicera', group: 'Herramientas', keys: ['P'] },
  { id: 'tool.pencil', name: 'Lápiz', group: 'Herramientas', keys: ['L'] },
  { id: 'tool.text', name: 'Texto (escribir con el teclado)', group: 'Herramientas', keys: ['T'] },
  { id: 'tool.marker', name: 'Fibrón grueso', group: 'Herramientas', keys: ['B'] },
  {
    id: 'tool.highlighter',
    name: 'Resaltador',
    group: 'Herramientas',
    keys: ['H']
  },
  { id: 'tool.eraser', name: 'Goma', group: 'Herramientas', keys: ['E'] },
  { id: 'tool.hand', name: 'Mano (mover la hoja)', group: 'Herramientas', keys: ['M'] },
  { id: 'tool.shape', name: 'Formas', group: 'Herramientas', keys: ['F'] },
  { id: 'tool.cursor', name: 'Puntero: cruceta o círculo', group: 'Herramientas', keys: ['C'] },
  { id: 'tool.ruler', name: 'Mostrar u ocultar la regla', group: 'Herramientas', keys: ['G'] },
  { id: 'size.1', name: 'Grosor fino', group: 'Herramientas', keys: ['1'] },
  { id: 'size.2', name: 'Grosor medio', group: 'Herramientas', keys: ['2'] },
  { id: 'size.3', name: 'Grosor grueso', group: 'Herramientas', keys: ['3'] },
  {
    id: 'edit.undo',
    name: 'Deshacer el último trazo',
    group: 'Herramientas',
    keys: ['Mod+Z']
  },
  {
    id: 'stickers.library',
    name: 'Abrir la biblioteca de stickers',
    group: 'Stickers'
  },
  {
    id: 'photos.insert',
    name: 'Insertar una foto en la hoja',
    group: 'Stickers'
  },
  {
    id: 'export.pdf',
    name: 'Exportar las hojas a la vista como PDF',
    group: 'Exportar'
  },
  {
    id: 'export.png',
    name: 'Exportar las hojas a la vista como PNG',
    group: 'Exportar'
  },
  {
    id: 'export.notebook',
    name: 'Exportar la libreta entera como PDF',
    group: 'Exportar'
  }
] as const satisfies readonly CommandInfo[]

export type CommandId = (typeof COMMANDS)[number]['id']

const byId = new Map<string, CommandInfo>(COMMANDS.map((c) => [c.id, c]))

export function commandInfo(id: string): CommandInfo | undefined {
  return byId.get(id)
}

interface CommandsStore {
  /** Lo que sabe hacer la app ahora, por comando. */
  handlers: Map<string, Handler>
  paletteOpen: boolean
  shortcutsOpen: boolean
}

export const useCommands = create<CommandsStore>(() => ({
  handlers: new Map(),
  paletteOpen: false,
  shortcutsOpen: false
}))

/** Agrega lo que hacen unos comandos; devuelve la función que los saca. */
export function registerCommands(list: Handler[]): () => void {
  useCommands.setState((s) => {
    const handlers = new Map(s.handlers)
    for (const h of list) handlers.set(h.id, h)
    return { handlers }
  })
  return () =>
    useCommands.setState((s) => {
      const handlers = new Map(s.handlers)
      for (const h of list) if (handlers.get(h.id) === h) handlers.delete(h.id)
      return { handlers }
    })
}

/** Si un comando se puede usar ahora. */
export function isAvailable(id: string): boolean {
  const h = useCommands.getState().handlers.get(id)
  return !!h && (h.enabled?.() ?? true)
}

export function runCommand(id: string): void {
  const h = useCommands.getState().handlers.get(id)
  if (h && (h.enabled?.() ?? true)) h.run()
}

/**
 * Registra comandos desde un componente mientras esté montado. Siempre se usa la versión
 * más reciente de cada función (con el estado actual del componente).
 */
export function useCommandHandlers(make: () => Handler[]): void {
  const ref = useRef(make)
  ref.current = make
  useEffect(() => {
    const latest = (id: string) => ref.current().find((x) => x.id === id)
    const list: Handler[] = ref.current().map((h) => ({
      id: h.id,
      run: () => latest(h.id)?.run(),
      enabled: () => {
        const l = latest(h.id)
        return !!l && (l.enabled?.() ?? true)
      }
    }))
    return registerCommands(list)
  }, [])
}

// ── Atajos ──────────────────────────────────────────────

const STORAGE = 'huella.shortcuts'

/** Atajos cambiados por el usuario (por id de comando); el resto usa los de por defecto. */
export const useShortcuts = create<{ overrides: Record<string, string[]> }>(() => ({
  overrides: (() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE) ?? '{}') as Record<string, string[]>
    } catch {
      return {}
    }
  })()
}))

useShortcuts.subscribe((s) => localStorage.setItem(STORAGE, JSON.stringify(s.overrides)))

export function keysFor(id: string): string[] {
  return useShortcuts.getState().overrides[id] ?? byId.get(id)?.keys ?? []
}

export function setKeys(id: string, keys: string[] | null): void {
  useShortcuts.setState((s) => {
    const overrides = { ...s.overrides }
    if (keys === null) delete overrides[id]
    else overrides[id] = keys
    return { overrides }
  })
}

export function resetAllKeys(): void {
  useShortcuts.setState({ overrides: {} })
}

/** El comando (activo o no) que ya usa un atajo, salvo `except`. */
export function commandWithKey(combo: string, except?: string): CommandInfo | null {
  for (const c of COMMANDS) {
    if (c.id !== except && keysFor(c.id).includes(combo)) return c
  }
  return null
}

const isMac = navigator.platform.toLowerCase().includes('mac')

/** Tecla pulsada → atajo normalizado (`Mod+Shift+B`). `null` si es solo un modificador. */
export function comboOf(e: KeyboardEvent): string | null {
  if (['Control', 'Meta', 'Shift', 'Alt', 'AltGraph', 'CapsLock', 'Dead', 'Unidentified'].includes(e.key)) return null
  let key = e.key === ' ' ? 'Space' : e.key
  const printable = key.length === 1
  if (printable) key = key.toUpperCase()
  const parts: string[] = []
  if (isMac ? e.metaKey : e.ctrlKey) parts.push('Mod')
  if (isMac && e.ctrlKey) parts.push('Ctrl')
  if (e.altKey) parts.push('Alt')
  // En símbolos ("+", "?") la tecla ya trae el Shift: no se cuenta dos veces.
  if (e.shiftKey && !(printable && !/[A-Z]/.test(key))) parts.push('Shift')
  parts.push(key)
  return parts.join('+')
}

const KEY_LABELS: Record<string, string> = {
  Mod: isMac ? '⌘' : 'Ctrl',
  Ctrl: 'Ctrl',
  Alt: isMac ? '⌥' : 'Alt',
  Shift: isMac ? '⇧' : 'Shift',
  ArrowRight: '→',
  ArrowLeft: '←',
  ArrowUp: '↑',
  ArrowDown: '↓',
  PageDown: 'AvPág',
  PageUp: 'RePág',
  Home: 'Inicio',
  End: 'Fin',
  Escape: 'Esc',
  Space: 'Espacio',
  '-': '−'
}

/** Atajo para mostrar: `Mod+Shift+B` → `Ctrl+Shift+B`. */
export function formatCombo(combo: string): string {
  return combo
    .split(/\+(?!$)/)
    .map((k) => KEY_LABELS[k] ?? k)
    .join('+')
}

/** Primer atajo de un comando, listo para un tooltip: ` (Ctrl+N)`, o nada. */
export function shortcutHint(id: string): string {
  const k = keysFor(id)[0]
  return k ? ` (${formatCombo(k)})` : ''
}

/** `hint(id)` para tooltips; re-renderiza cuando cambian los atajos. */
export function useHints(): (id: CommandId) => string {
  useShortcuts((s) => s.overrides)
  return shortcutHint
}

/** Re-renderiza cuando cambian los atajos (para tooltips que los muestran). */
export function useShortcutHint(id: string): string {
  useShortcuts((s) => s.overrides[id])
  return shortcutHint(id)
}

function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)
}

/**
 * Escucha de teclado de toda la app. `blocked`: hay un diálogo abierto (ahí las teclas son del diálogo).
 * Devuelve la función que lo saca.
 */
export function installShortcuts(blocked: () => boolean): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || isTyping(e) || blocked()) return
    const combo = comboOf(e)
    if (!combo) return
    const { handlers } = useCommands.getState()
    for (const c of COMMANDS) {
      if (!keysFor(c.id).includes(combo)) continue
      const h = handlers.get(c.id)
      if (!h || (h.enabled && !h.enabled())) continue
      e.preventDefault()
      if (e.repeat && !('repeat' in c && c.repeat)) return
      h.run()
      return
    }
  }
  window.addEventListener('keydown', onKey)
  return () => window.removeEventListener('keydown', onKey)
}
