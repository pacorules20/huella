import type { ReactNode } from 'react'
import { Eraser, Highlighter, PenLine, Pencil, Undo2 } from 'lucide-react'
import type { Tool } from '@shared/types'
import { colorsFor, SIZES, TOOL_LABELS, useTools } from '../../store/tools'
import { useHints, type CommandId } from '../../store/commands'

const TOOLS: { tool: Tool; icon: ReactNode; command: CommandId }[] = [
  { tool: 'pen', icon: <PenLine size={18} />, command: 'tool.pen' },
  { tool: 'pencil', icon: <Pencil size={18} />, command: 'tool.pencil' },
  { tool: 'highlighter', icon: <Highlighter size={18} />, command: 'tool.highlighter' },
  { tool: 'eraser', icon: <Eraser size={18} />, command: 'tool.eraser' }
]
const SIZE_COMMANDS: CommandId[] = ['size.1', 'size.2', 'size.3']

export function Toolbar({ onUndo }: { onUndo: () => void }) {
  const { tool, inkColor, highlighterColor, sizeIndex, canUndo, setTool, setColor, setSize } = useTools()
  const sizes = SIZES[tool]
  const maxSize = Math.max(...sizes)
  const hint = useHints()
  const activeColor = tool === 'highlighter' ? highlighterColor : tool === 'eraser' ? null : inkColor

  return (
    <div
      className="toolbar"
      style={{ '--ink': activeColor ?? 'var(--text-muted)' } as React.CSSProperties}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="tb-group">
        {TOOLS.map((t) => (
          <button
            key={t.tool}
            className={`tb-btn ${tool === t.tool ? 'active' : ''}`}
            title={TOOL_LABELS[t.tool] + hint(t.command)}
            onClick={() => setTool(t.tool)}
          >
            {t.icon}
            {/* Bajo la herramienta activa, la tinta que va a dejar. */}
            {tool === t.tool && t.tool !== 'eraser' && <span className="tb-ink" />}
          </button>
        ))}
      </div>

      <div className="tb-sep" />

      <div className="tb-group">
        {colorsFor(tool).map((c) => (
          <button
            key={c.value}
            className={`tb-swatch ${activeColor === c.value ? 'active' : ''}`}
            title={c.name}
            style={{ '--swatch': c.value } as React.CSSProperties}
            onClick={() => setColor(c.value)}
          />
        ))}
      </div>

      <div className="tb-sep" />

      <div className="tb-group">
        {sizes.map((s, i) => (
          <button
            key={s}
            className={`tb-btn ${sizeIndex[tool] === i ? 'active' : ''}`}
            title={`Grosor ${i + 1}` + hint(SIZE_COMMANDS[i])}
            onClick={() => setSize(i)}
          >
            <span
              className={`tb-size ${tool === 'eraser' ? 'ring' : ''}`}
              style={{ width: 4 + (s / maxSize) * 12, height: 4 + (s / maxSize) * 12 }}
            />
          </button>
        ))}
      </div>

      <div className="tb-sep" />

      <button
        className="tb-btn"
        title={'Deshacer el último trazo' + hint('edit.undo')}
        disabled={!canUndo}
        onClick={onUndo}
      >
        <Undo2 size={18} />
      </button>
    </div>
  )
}
