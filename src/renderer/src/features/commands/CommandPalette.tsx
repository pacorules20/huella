import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as RKeyboardEvent,
  type ReactNode
} from 'react'
import { BookOpen, ChevronRight } from 'lucide-react'
import type { TreeNode } from '@shared/types'
import { COMMANDS, formatCombo, isAvailable, keysFor, runCommand, useCommands } from '../../store/commands'
import { useVault, vaultState } from '../../store/vault'

/**
 * Paleta de comandos (Ctrl+P), como la de Obsidian: se escribe parte del nombre y Enter.
 * Además de los comandos, lista las libretas del vault para abrirlas.
 */

interface Item {
  key: string
  label: string
  hint?: string
  icon?: ReactNode
  shortcut?: string
  run: () => void
}

const RECENT = 'huella.recentCommands'

function recent(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT) ?? '[]') as string[]
  } catch {
    return []
  }
}

function remember(key: string): void {
  localStorage.setItem(RECENT, JSON.stringify([key, ...recent().filter((k) => k !== key)].slice(0, 8)))
}

/** Sin tildes y en minúscula: "lapiz" encuentra "Lápiz". */
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Puntaje de coincidencia (menor es mejor), o null si no coincide: cada palabra buscada tiene que aparecer. */
function score(query: string, text: string): number | null {
  const words = norm(query).split(/\s+/).filter(Boolean)
  const t = norm(text)
  let total = 0
  for (const w of words) {
    const i = t.indexOf(w)
    if (i === -1) return null
    // Mejor si la palabra arranca una palabra del texto.
    total += i === 0 || t[i - 1] === ' ' ? i * 0.1 : i + 10
  }
  return total
}

function notebooksOf(node: TreeNode | null, out: { name: string; path: string; folder: string }[] = []) {
  if (!node) return out
  if (node.kind === 'notebook') {
    out.push({ name: node.name, path: node.path, folder: node.path.split('/').slice(0, -1).join('/') })
  } else for (const c of node.children) notebooksOf(c, out)
  return out
}

export function CommandPalette() {
  const open = useCommands((s) => s.paletteOpen)
  if (!open) return null
  return <Palette />
}

function Palette() {
  const [query, setQuery] = useState('')
  const [sel, setSel] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const tree = useVault((s) => s.tree)
  const close = () => useCommands.setState({ paletteOpen: false })

  const items = useMemo(() => {
    const all: Item[] = COMMANDS.filter((c) => c.id !== 'app.palette' && isAvailable(c.id)).map((c) => ({
      key: c.id,
      label: c.name,
      hint: c.group,
      icon: <ChevronRight size={14} />,
      shortcut: keysFor(c.id)[0],
      run: () => runCommand(c.id)
    }))
    for (const nb of notebooksOf(tree)) {
      all.push({
        key: `open:${nb.path}`,
        label: `Abrir ${nb.name}`,
        hint: nb.folder || 'Libreta',
        icon: <BookOpen size={14} />,
        run: () => vaultState.openTab(nb.path, nb.name)
      })
    }
    if (!query.trim()) {
      // Sin buscar nada: primero lo usado hace poco.
      const r = recent()
      const rank = (it: Item) => {
        const i = r.indexOf(it.key)
        return i === -1 ? Infinity : i
      }
      return all
        .map((it, i) => ({ it, i }))
        .sort((a, b) => rank(a.it) - rank(b.it) || a.i - b.i)
        .map((x) => x.it)
    }
    return all
      .map((it) => ({ it, s: score(query, `${it.label} ${it.hint ?? ''}`) }))
      .filter((x): x is { it: Item; s: number } => x.s !== null)
      .sort((a, b) => a.s - b.s)
      .map((x) => x.it)
  }, [query, tree])

  useEffect(() => setSel(0), [query])

  // Que la opción elegida siempre se vea.
  useLayoutEffect(() => {
    listRef.current?.querySelector('.palette-item.selected')?.scrollIntoView({ block: 'nearest' })
  }, [sel, items])

  const choose = (it: Item | undefined) => {
    if (!it) return
    close()
    remember(it.key)
    // Después de cerrar: el comando puede abrir otro diálogo.
    setTimeout(it.run, 0)
  }

  const onKey = (e: RKeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSel((i) => Math.min(items.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSel((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose(items[sel])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      close()
    }
  }

  return (
    <div className="palette-backdrop" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="palette" role="dialog" aria-label="Paleta de comandos">
        <input
          className="palette-input"
          autoFocus
          placeholder="Escribí un comando o el nombre de una libreta…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKey}
          onBlur={(e) => e.currentTarget.focus()}
        />
        <div className="palette-list" ref={listRef}>
          {items.length === 0 && <div className="palette-empty">Nada coincide con “{query}”</div>}
          {items.map((it, i) => (
            <button
              key={it.key}
              className={`palette-item ${i === sel ? 'selected' : ''}`}
              onPointerMove={() => i !== sel && setSel(i)}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => choose(it)}
            >
              <span className="palette-icon">{it.icon}</span>
              <span className="palette-label">{it.label}</span>
              {it.hint && <span className="palette-hint">{it.hint}</span>}
              {it.shortcut && <kbd>{formatCombo(it.shortcut)}</kbd>}
            </button>
          ))}
        </div>
        <div className="palette-footer">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> moverse
          </span>
          <span>
            <kbd>Enter</kbd> usar
          </span>
          <span>
            <kbd>Esc</kbd> cerrar
          </span>
        </div>
      </div>
    </div>
  )
}
