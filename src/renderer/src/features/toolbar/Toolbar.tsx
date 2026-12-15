import type { ReactNode } from 'react'
import {
  Brush,
  Circle,
  Eraser,
  Hand,
  Highlighter,
  MoveUpRight,
  PenLine,
  Pencil,
  Ruler as RulerIcon,
  Shapes,
  Slash,
  Square,
  Triangle,
  Type,
  Undo2
} from 'lucide-react'
import type { Tool } from '@shared/types'
import { colorsFor, SHAPE_LABELS, SIZES, TOOL_LABELS, useTools, type ShapeKind } from '../../store/tools'
import { useHints, type CommandId } from '../../store/commands'
import { toggleRuler, useRuler } from '../ruler/rulerState'

const TOOLS: { tool: Tool; icon: ReactNode; command: CommandId }[] = [
  { tool: 'pen', icon: <PenLine size={18} />, command: 'tool.pen' },
  { tool: 'pencil', icon: <Pencil size={18} />, command: 'tool.pencil' },
  { tool: 'marker', icon: <Brush size={18} />, command: 'tool.marker' },
  { tool: 'highlighter', icon: <Highlighter size={18} />, command: 'tool.highlighter' },
  { tool: 'text', icon: <Type size={18} />, command: 'tool.text' },
  { tool: 'eraser', icon: <Eraser size={18} />, command: 'tool.eraser' }
]
const SHAPES: { kind: ShapeKind; icon: ReactNode }[] = [
  { kind: 'line', icon: <Slash size={17} /> },
  { kind: 'arrow', icon: <MoveUpRight size={17} /> },
  { kind: 'rect', icon: <Square size={17} /> },
  { kind: 'ellipse', icon: <Circle size={17} /> },
  { kind: 'triangle', icon: <Triangle size={17} /> }
]
const SHAPE_ICONS = Object.fromEntries(SHAPES.map((s) => [s.kind, s.icon])) as Record<ShapeKind, ReactNode>
const SIZE_COMMANDS: CommandId[] = ['size.1', 'size.2', 'size.3']

export function Toolbar({ onUndo }: { onUndo: () => void }) {
  const { mode, shape, tool, inkColor, highlighterColor, sizeIndex, canUndo, setMode, setShape, setTool, setColor, setSize } =
    useTools()
  const rulerOn = useRuler((s) => s.on)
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
        <button
          className={`tb-btn ${mode === 'hand' ? 'active' : ''}`}
          title={'Mano: mover la hoja' + hint('tool.hand')}
          onClick={() => setMode('hand')}
        >
          <Hand size={18} />
        </button>
        {TOOLS.map((t) => (
          <button
            key={t.tool}
            className={`tb-btn ${mode === 'ink' && tool === t.tool ? 'active' : ''}`}
            title={TOOL_LABELS[t.tool] + hint(t.command)}
            onClick={() => setTool(t.tool)}
          >
            {t.icon}
            {/* Bajo la herramienta activa, la tinta que va a dejar. */}
            {mode === 'ink' && tool === t.tool && t.tool !== 'eraser' && <span className="tb-ink" />}
          </button>
        ))}
        <button
          className={`tb-btn ${mode === 'shape' ? 'active' : ''}`}
          title={'Formas' + hint('tool.shape')}
          onClick={() => setMode('shape')}
        >
          {mode === 'shape' ? SHAPE_ICONS[shape] : <Shapes size={18} />}
          {mode === 'shape' && <span className="tb-ink" />}
        </button>
        <button
          className={`tb-btn ${rulerOn ? 'active' : ''}`}
          title={(rulerOn ? 'Guardar la regla' : 'Regla') + hint('tool.ruler')}
          onClick={toggleRuler}
        >
          <RulerIcon size={18} />
        </button>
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
            title={(tool === 'text' ? ['Letra chica', 'Letra mediana', 'Letra grande'][i] : `Grosor ${i + 1}`) + hint(SIZE_COMMANDS[i])}
            onClick={() => setSize(i)}
          >
            {tool === 'text' ? (
              <span className="tb-letter" style={{ fontSize: 9 + (s / maxSize) * 9 }}>
                A
              </span>
            ) : (
              <span
                className={`tb-size ${tool === 'eraser' ? 'ring' : ''}`}
                style={{ width: 4 + (s / maxSize) * 12, height: 4 + (s / maxSize) * 12 }}
              />
            )}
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

      {/* Con formas, la forma a dibujar, flotando arriba de la barra (Shift: cuadrada o cada 15°). */}
      {mode === 'shape' && (
        <div className="tb-shapes">
          {SHAPES.map((sh) => (
            <button
              key={sh.kind}
              className={`tb-btn ${shape === sh.kind ? 'active' : ''}`}
              title={SHAPE_LABELS[sh.kind] + ' (Shift: recta cada 15°, cuadrado o círculo)'}
              onClick={() => setShape(sh.kind)}
            >
              {sh.icon}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
