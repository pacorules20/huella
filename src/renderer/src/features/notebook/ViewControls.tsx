import type { ReactNode } from 'react'
import { BookOpen, PanelLeft, PanelRight, RotateCcw, RotateCw, ZoomIn, ZoomOut } from 'lucide-react'
import type { SpreadView } from '../../store/vault'
import { useZoomLabel, ZOOM_MAX, ZOOM_MIN } from '../../store/camera'
import { useHints, type CommandId } from '../../store/commands'

interface Props {
  view: SpreadView
  onView: (v: SpreadView) => void
  onZoomIn: () => void
  onZoomOut: () => void
  onFit: () => void
  /** Girar la vista 15° (-1: a la izquierda, 1: a la derecha). */
  onRotate: (dir: 1 | -1) => void
  onStraighten: () => void
  children?: ReactNode
}

const VIEWS: {
  view: SpreadView
  icon: ReactNode
  label: string
  command: CommandId
}[] = [
  {
    view: 'left',
    icon: <PanelLeft size={17} />,
    label: 'Solo la hoja izquierda (P1)',
    command: 'view.left'
  },
  {
    view: 'both',
    icon: <BookOpen size={17} />,
    label: 'Las dos hojas',
    command: 'view.both'
  },
  {
    view: 'right',
    icon: <PanelRight size={17} />,
    label: 'Solo la hoja derecha (P2)',
    command: 'view.right'
  }
]

/** Escalones de los botones de zoom. Ctrl+rueda y pellizco hacen zoom continuo. */
const STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5]

export const zoomIn = (z: number) => STEPS.find((s) => s > z + 0.001) ?? ZOOM_MAX
export const zoomOut = (z: number) => [...STEPS].reverse().find((s) => s < z - 0.001) ?? ZOOM_MIN

/** Controles flotantes: qué hojas se ven, el zoom y el giro. */
export function ViewControls({ view, onView, onZoomIn, onZoomOut, onFit, onRotate, onStraighten, children }: Props) {
  const zoom = useZoomLabel((s) => s.zoom)
  const deg = useZoomLabel((s) => s.deg)
  const hint = useHints()
  return (
    <div className="view-controls" onPointerDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <div className="tb-group">
        {VIEWS.map((v) => (
          <button
            key={v.view}
            className={`tb-btn ${view === v.view ? 'active' : ''}`}
            title={v.label + hint(v.command)}
            onClick={() => onView(v.view)}
          >
            {v.icon}
          </button>
        ))}
      </div>
      <div className="tb-sep" />
      <div className="tb-group">
        <button className="tb-btn" title={'Alejar' + hint('zoom.out')} disabled={zoom <= ZOOM_MIN} onClick={onZoomOut}>
          <ZoomOut size={17} />
        </button>
        <button className="zoom-label" title={'Ajustar a la ventana' + hint('zoom.fit')} onClick={onFit}>
          {Math.round(zoom * 100)}%
        </button>
        <button className="tb-btn" title={'Acercar' + hint('zoom.in')} disabled={zoom >= ZOOM_MAX} onClick={onZoomIn}>
          <ZoomIn size={17} />
        </button>
      </div>
      <div className="tb-sep" />
      <div className="tb-group">
        <button
          className="tb-btn"
          title={'Girar a la izquierda' + hint('view.rotate.ccw')}
          onClick={() => onRotate(-1)}
        >
          <RotateCcw size={17} />
        </button>
        {deg !== 0 && (
          <button className="zoom-label" title={'Enderezar' + hint('view.rotate.reset')} onClick={onStraighten}>
            {deg}°
          </button>
        )}
        <button
          className="tb-btn"
          title={'Girar a la derecha (o R + arrastrar)' + hint('view.rotate.cw')}
          onClick={() => onRotate(1)}
        >
          <RotateCw size={17} />
        </button>
      </div>
      {children && (
        <>
          <div className="tb-sep" />
          <div className="tb-group">{children}</div>
        </>
      )}
    </div>
  )
}
