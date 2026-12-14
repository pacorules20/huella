import type { ReactNode } from 'react'
import { Eraser, Highlighter, PenLine, Pencil, Undo2 } from 'lucide-react'
import type { Tool } from '@shared/types'
import { colorsFor, SIZES, TOOL_LABELS, useTools } from '../../store/tools'

const TOOLS: { tool: Tool; icon: ReactNode; key: string }[] = [
  { tool: 'pen', icon: <PenLine size={18} />, key: 'P' },
  { tool: 'pencil', icon: <Pencil size={18} />, key: 'L' },
  { tool: 'highlighter', icon: <Highlighter size={18} />, key: 'H' },
  { tool: 'eraser', icon: <Eraser size={18} />, key: 'E' }
]

export function Toolbar({ onUndo }: { onUndo: () => void }) {
  const { tool, inkColor, highlighterColor, sizeIndex, canUndo, setTool, setColor, setSize } = useTools()
  const sizes = SIZES[tool]
  const maxSize = Math.max(...sizes)
  const activeColor = tool === 'highlighter' ? highlighterColor : tool === 'eraser' ? null : inkColor

  return (
    <div className="toolbar" onPointerDown={(e) => e.stopPropagation()}>
      <div className="tb-group">
        {TOOLS.map((t) => (
          <button
            key={t.tool}
            className={`tb-btn ${tool === t.tool ? 'active' : ''}`}
            title={`${TOOL_LABELS[t.tool]} (${t.key})`}
            onClick={() => setTool(t.tool)}
          >
            {t.icon}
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
            title={`Grosor ${i + 1} (${i + 1})`}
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

      <button className="tb-btn" title="Deshacer el último trazo (Ctrl+Z)" disabled={!canUndo} onClick={onUndo}>
        <Undo2 size={18} />
      </button>
    </div>
  )
}
