import { A4 } from '@shared/types'
import type { TemplateInk } from './templates'

/**
 * Plantillas armadas (hábitos, ánimo, agenda mensual y reseña), descritas como una lista de
 * primitivas en mm. Las dibujan tanto el canvas de la vista (`drawTemplate.ts`) como el
 * SVG de miniaturas (`PageTemplate.tsx`), así la geometría vive en un solo lugar.
 *
 * Hábitos, ánimo y agenda mensual están pensadas para la hoja girada a la derecha (apaisada): se diseñan en
 * un plano apaisado de A4.h × A4.w y al final se llevan a la hoja (ver `toPage`), con los
 * textos girados para que se lean derechos en ese plano.
 *
 * El mes no se conoce, así que van 31 días numerados y el nombre del mes (y los días de
 * la semana, si se quieren) se escriben a mano.
 */

type Color = keyof TemplateInk

export type Prim =
  /** `w`: grosor como múltiplo del trazo base de las plantillas. */
  | { t: 'line'; x1: number; y1: number; x2: number; y2: number; w: number; color: Color }
  | { t: 'circle'; cx: number; cy: number; r: number; w: number; color: Color }
  /** Curva cuadrática (las bocas de las caritas). */
  | { t: 'quad'; x1: number; y1: number; cx: number; cy: number; x2: number; y2: number; w: number; color: Color }
  | { t: 'dot'; x: number; y: number; r: number; color: Color }
  /** Contorno cerrado (las estrellas de la reseña). */
  | { t: 'poly'; pts: number[]; w: number; color: Color }
  /** `rot`: giro del texto en grados alrededor de (x, y). */
  | { t: 'text'; x: number; y: number; s: string; size: number; anchor: 'start' | 'middle'; rot: number }

// Plano apaisado: ancho LW (el alto de la hoja) × alto LH (el ancho de la hoja).
const LW = A4.h
const M = 12 // margen, mm
const X0 = M
const X1 = LW - M
const TITLE_Y = 22
const TABLE_TOP = 30
const BOTTOM = A4.w - 12
const DAY_ROW = 8
const DAYS = 31

function rect(out: Prim[], x0: number, y0: number, x1: number, y1: number, w: number, color: Color) {
  out.push({ t: 'line', x1: x0, y1: y0, x2: x1, y2: y0, w, color })
  out.push({ t: 'line', x1: x1, y1: y0, x2: x1, y2: y1, w, color })
  out.push({ t: 'line', x1: x1, y1: y1, x2: x0, y2: y1, w, color })
  out.push({ t: 'line', x1: x0, y1: y1, x2: x0, y2: y0, w, color })
}

/** Renglón del título (para escribir el mes) con su etiqueta. */
function title(out: Prim[], label: string) {
  out.push({ t: 'text', x: X0, y: TITLE_Y - 2, s: label, size: 3, anchor: 'start', rot: 0 })
  out.push({ t: 'line', x1: X0, y1: TITLE_Y, x2: X1, y2: TITLE_Y, w: 1, color: 'line' })
}

/** Fila de días: números 1–31 centrados en cada columna, de izquierda a derecha. */
function dayNumbers(out: Prim[], left: number, colW: number) {
  for (let d = 0; d < DAYS; d++) {
    out.push({
      t: 'text',
      x: left + (d + 0.5) * colW,
      y: TABLE_TOP + DAY_ROW / 2 + 1,
      s: String(d + 1),
      size: 2.8,
      anchor: 'middle',
      rot: 0
    })
  }
}

/** Tabla de hábitos: una fila por hábito (el nombre se escribe a la izquierda) y una casilla por día. */
function habitTracker(): Prim[] {
  const out: Prim[] = []
  const habits = 16
  const gx = X0 + 50 // columna de nombres
  const gy = TABLE_TOP + DAY_ROW
  const colW = (X1 - gx) / DAYS
  const rowH = (BOTTOM - gy) / habits
  title(out, 'HÁBITOS')
  for (let d = 1; d < DAYS; d++) {
    const x = gx + d * colW
    out.push({ t: 'line', x1: x, y1: TABLE_TOP, x2: x, y2: BOTTOM, w: 1, color: 'lineSoft' })
  }
  for (let i = 1; i < habits; i++) {
    const y = gy + i * rowH
    out.push({ t: 'line', x1: X0, y1: y, x2: X1, y2: y, w: 1, color: 'line' })
  }
  out.push({ t: 'line', x1: X0, y1: gy, x2: X1, y2: gy, w: 2, color: 'line' })
  out.push({ t: 'line', x1: gx, y1: TABLE_TOP, x2: gx, y2: BOTTOM, w: 2, color: 'line' })
  rect(out, X0, TABLE_TOP, X1, BOTTOM, 2, 'line')
  dayNumbers(out, gx, colW)
  return out
}

/** Cinco caritas, de muy contento (arriba) a muy triste (abajo). */
const MOODS = [3, 1.6, 0, -1.6, -3]

/**
 * Gráfico de ánimo: una columna por día sobre papel punteado y cinco niveles marcados con
 * caritas; cada día se marca un punto en su nivel y se unen con una línea.
 */
function moodTracker(): Prim[] {
  const out: Prim[] = []
  const gx = X0 + 24 // columna de caritas
  const gy = TABLE_TOP + DAY_ROW
  const colW = (X1 - gx) / DAYS
  const levelH = (BOTTOM - gy) / MOODS.length
  title(out, 'ÁNIMO')
  // Guía suave en cada nivel.
  MOODS.forEach((_, i) => {
    const y = gy + (i + 0.5) * levelH
    out.push({ t: 'line', x1: gx, y1: y, x2: X1, y2: y, w: 1, color: 'lineSoft' })
  })
  // Puntos: uno por día cada cuarto de nivel (caen justo sobre cada nivel).
  for (let d = 0; d < DAYS; d++) {
    const x = gx + (d + 0.5) * colW
    for (let j = 1; j < MOODS.length * 4; j++) {
      out.push({ t: 'dot', x, y: gy + (j / 4) * levelH, r: 0.3, color: 'dot' })
    }
  }
  // Caritas.
  const cx = (X0 + gx) / 2
  const r = 7
  MOODS.forEach((k, i) => {
    const cy = gy + (i + 0.5) * levelH
    out.push({ t: 'circle', cx, cy, r, w: 2.5, color: 'line' })
    out.push({ t: 'dot', x: cx - 2.4, y: cy - 1.6, r: 0.65, color: 'line' })
    out.push({ t: 'dot', x: cx + 2.4, y: cy - 1.6, r: 0.65, color: 'line' })
    const my = cy + 2.4 + (k < 0 ? 1.2 : 0)
    out.push({ t: 'quad', x1: cx - 3, y1: my, cx, cy: my + k, x2: cx + 3, y2: my, w: 2.5, color: 'line' })
  })
  out.push({ t: 'line', x1: X0, y1: gy, x2: X1, y2: gy, w: 2, color: 'line' })
  out.push({ t: 'line', x1: gx, y1: TABLE_TOP, x2: gx, y2: BOTTOM, w: 2, color: 'line' })
  rect(out, X0, TABLE_TOP, X1, BOTTOM, 2, 'line')
  dayNumbers(out, gx, colW)
  return out
}

/**
 * Del plano apaisado a la hoja. Con la hoja girada 90° a la derecha, el punto (x, y) de
 * la hoja se ve en (A4.h − y, x); acá se hace la vuelta: (u, v) → (v, A4.h − u).
 */
function toPage(list: Prim[]): Prim[] {
  const px = (_u: number, v: number) => v
  const py = (u: number) => A4.h - u
  return list.map((p): Prim => {
    switch (p.t) {
      case 'line':
        return { ...p, x1: px(p.x1, p.y1), y1: py(p.x1), x2: px(p.x2, p.y2), y2: py(p.x2) }
      case 'circle':
        return { ...p, cx: px(p.cx, p.cy), cy: py(p.cx) }
      case 'quad':
        return {
          ...p,
          x1: px(p.x1, p.y1),
          y1: py(p.x1),
          cx: px(p.cx, p.cy),
          cy: py(p.cx),
          x2: px(p.x2, p.y2),
          y2: py(p.x2)
        }
      case 'dot':
        return { ...p, x: px(p.x, p.y), y: py(p.x) }
      case 'poly':
        return { ...p, pts: p.pts.map((_, i) => (i % 2 ? py(p.pts[i - 1]) : px(p.pts[i], p.pts[i + 1]))) }
      case 'text':
        return { ...p, x: px(p.x, p.y), y: py(p.x), rot: p.rot - 90 }
    }
  })
}

const WEEKDAYS = ['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM']

/** Agenda mensual: semana de lunes a domingo, seis semanas y una columna de notas. */
function monthly(): Prim[] {
  const out: Prim[] = []
  const notesW = 48
  const cx1 = X1 - notesW
  const gy = TABLE_TOP + DAY_ROW
  const colW = (cx1 - X0) / 7
  const rowH = (BOTTOM - gy) / 6
  title(out, 'MES')
  for (let r = 1; r < 6; r++) {
    const y = gy + r * rowH
    out.push({ t: 'line', x1: X0, y1: y, x2: cx1, y2: y, w: 1, color: 'line' })
  }
  for (let c = 1; c < 7; c++) {
    const x = X0 + c * colW
    out.push({ t: 'line', x1: x, y1: TABLE_TOP, x2: x, y2: BOTTOM, w: 1, color: 'line' })
  }
  WEEKDAYS.forEach((d, c) => {
    out.push({ t: 'text', x: X0 + (c + 0.5) * colW, y: TABLE_TOP + DAY_ROW / 2 + 1, s: d, size: 2.8, anchor: 'middle', rot: 0 })
  })
  // Notas: renglones suaves.
  out.push({ t: 'text', x: cx1 + 4, y: TABLE_TOP + DAY_ROW / 2 + 1, s: 'NOTAS', size: 2.8, anchor: 'start', rot: 0 })
  for (let y = gy + 8; y < BOTTOM - 0.5; y += 8) {
    out.push({ t: 'line', x1: cx1 + 4, y1: y, x2: X1 - 4, y2: y, w: 1, color: 'lineSoft' })
  }
  out.push({ t: 'line', x1: X0, y1: gy, x2: X1, y2: gy, w: 2, color: 'line' })
  out.push({ t: 'line', x1: cx1, y1: TABLE_TOP, x2: cx1, y2: BOTTOM, w: 2, color: 'line' })
  rect(out, X0, TABLE_TOP, X1, BOTTOM, 2, 'line')
  return out
}

function star(cx: number, cy: number, r: number): number[] {
  const pts: number[] = []
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5
    const rr = i % 2 ? r * 0.42 : r
    pts.push(cx + rr * Math.cos(a), cy + rr * Math.sin(a))
  }
  return pts
}

/** Recuadro con etiqueta arriba y renglones suaves adentro. */
function box(out: Prim[], label: string, y0: number, y1: number) {
  const x0 = 14
  const x1 = A4.w - 14
  rect(out, x0, y0, x1, y1, 1.5, 'line')
  out.push({ t: 'text', x: x0 + 4, y: y0 + 6, s: label, size: 2.8, anchor: 'start', rot: 0 })
  for (let y = y0 + 15; y < y1 - 3; y += 8) {
    out.push({ t: 'line', x1: x0 + 4, y1: y, x2: x1 - 4, y2: y, w: 1, color: 'lineSoft' })
  }
}

/**
 * Reseña genérica (libro, película, serie, disco…): lugar para una foto o un dibujo,
 * datos, calificación con estrellas, resumen y opinión. Va vertical.
 */
function review(): Prim[] {
  const out: Prim[] = []
  const L = 14
  const R = A4.w - 14
  out.push({ t: 'text', x: L, y: 20, s: 'RESEÑA', size: 3, anchor: 'start', rot: 0 })
  out.push({ t: 'line', x1: L, y1: 22, x2: R, y2: 22, w: 1, color: 'line' })
  // Foto / portada / dibujo.
  const fx1 = 84
  const fy0 = 32
  const fy1 = 126
  rect(out, L, fy0, fx1, fy1, 1.5, 'line')
  // Calificación.
  for (let i = 0; i < 5; i++) {
    out.push({ t: 'poly', pts: star((L + fx1) / 2 + (i - 2) * 12, 137, 4), w: 1.5, color: 'line' })
  }
  // Datos.
  const fx = 92
  const fields = ['TÍTULO', 'AUTOR', 'GÉNERO', 'EMPECÉ', 'TERMINÉ', 'FORMATO']
  fields.forEach((f, i) => {
    const y = 38 + i * 10
    out.push({ t: 'text', x: fx, y, s: f, size: 2.8, anchor: 'start', rot: 0 })
    out.push({ t: 'line', x1: fx + 18, y1: y + 0.6, x2: R, y2: y + 0.6, w: 1, color: 'line' })
  })
  const sy = 38 + fields.length * 10
  out.push({ t: 'text', x: fx, y: sy, s: 'RESUMEN', size: 2.8, anchor: 'start', rot: 0 })
  out.push({ t: 'line', x1: fx + 18, y1: sy + 0.6, x2: R, y2: sy + 0.6, w: 1, color: 'lineSoft' })
  for (let y = sy + 8; y <= 140; y += 8) {
    out.push({ t: 'line', x1: fx, y1: y, x2: R, y2: y, w: 1, color: 'lineSoft' })
  }
  box(out, 'OPINIÓN', 150, A4.h - 12)
  return out
}

type TrackerId = 'habits' | 'mood' | 'monthly' | 'review'

const cache: Partial<Record<TrackerId, Prim[]>> = {}

export function trackerPrims(id: TrackerId): Prim[] {
  return (cache[id] ??=
    id === 'review' ? review() : toPage(id === 'habits' ? habitTracker() : id === 'mood' ? moodTracker() : monthly()))
}
