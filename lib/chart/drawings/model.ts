/**
 * Chart drawings (TradingView-style, shared by Pasar → Chart and Studio), pure model:
 * types, localStorage format (versioned + validated), and the undo stack.
 *
 * A drawing is anchored to (time, price): `t` is a candle open time in unix
 * seconds (UTC, snapped to a bar; future bars are extrapolated by the bar
 * step) and `p` a price. Pixels are derived at draw time (./anchor.ts), so
 * drawings stay put when the chart is panned or zoomed.
 */

export type DrawingType = 'trend' | 'ray' | 'hline' | 'hray' | 'rect' | 'fib'
export type DrawingTool = 'cursor' | DrawingType

export interface Anchor {
  /** Candle open time, unix seconds (UTC). */
  t: number
  p: number
}

export interface Drawing {
  id: string
  type: DrawingType
  points: Anchor[]
  color: string
}

export const DRAWING_TYPES: DrawingType[] = ['trend', 'ray', 'hline', 'hray', 'rect', 'fib']

/** Clicks needed to place each type. */
export const POINTS_NEEDED: Record<DrawingType, number> = {
  trend: 2,
  ray: 2,
  hline: 1,
  hray: 1,
  rect: 2,
  fib: 2,
}

export const TOOL_LABEL: Record<DrawingTool, string> = {
  cursor: 'Kursor',
  trend: 'Garis tren',
  ray: 'Garis tren diperpanjang',
  hline: 'Garis horizontal',
  hray: 'Sinar horizontal',
  rect: 'Kotak',
  fib: 'Fibonacci',
}

export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] as const

/** Colour presets (readable on the dark and the light chart). */
export const DRAWING_COLORS = ['#38bdf8', '#f59e0b', '#a78bfa', '#f472b6', '#94a3b8'] as const
export const DEFAULT_DRAWING_COLOR = DRAWING_COLORS[0]

export const DRAWINGS_STORAGE_VERSION = 1
const STORAGE_PREFIX = 'bmtm.studio.drawings.v1'
/** Hard cap so a runaway loop cannot fill localStorage. */
export const MAX_DRAWINGS = 200

/**
 * localStorage key per user + symbol + timeframe:
 * `bmtm.studio.drawings.v1:<user>:<SYMBOL>:<TF>` (user = account id, or "anon").
 * The same key on Pasar → Chart and in Studio, so an ETH 4H drawing shows in both
 * (the "studio" prefix is kept so drawings made before the move stay).
 */
export function drawingsStorageKey(userId: string | null | undefined, symbol: string, timeframe: string): string {
  return `${STORAGE_PREFIX}:${userId || 'anon'}:${symbol.toUpperCase()}:${timeframe}`
}

let _seq = 0
export function newDrawingId(): string {
  _seq += 1
  return `d${Date.now().toString(36)}${_seq}`
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function validAnchor(v: unknown): v is Anchor {
  if (!v || typeof v !== 'object') return false
  const a = v as Record<string, unknown>
  return isNum(a.t) && a.t > 0 && isNum(a.p)
}

/** One drawing from untrusted data, or null when anything is off. */
export function parseDrawing(v: unknown): Drawing | null {
  if (!v || typeof v !== 'object') return null
  const d = v as Record<string, unknown>
  if (typeof d.id !== 'string' || d.id === '' || d.id.length > 64) return null
  if (typeof d.type !== 'string' || !DRAWING_TYPES.includes(d.type as DrawingType)) return null
  const type = d.type as DrawingType
  if (!Array.isArray(d.points) || d.points.length !== POINTS_NEEDED[type] || !d.points.every(validAnchor)) return null
  const color = typeof d.color === 'string' && (DRAWING_COLORS as readonly string[]).includes(d.color) ? d.color : DEFAULT_DRAWING_COLOR
  return { id: d.id, type, points: d.points.map((p) => ({ t: p.t, p: p.p })), color }
}

export function serializeDrawings(drawings: Drawing[]): string {
  return JSON.stringify({ v: DRAWINGS_STORAGE_VERSION, drawings: drawings.slice(0, MAX_DRAWINGS) })
}

/**
 * Parses stored drawings. Corrupt JSON, another version or a wrong shape gives
 * [] (ignored); single invalid drawings are dropped, valid ones kept.
 */
export function deserializeDrawings(raw: string | null | undefined): Drawing[] {
  if (!raw) return []
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return []
  }
  if (!data || typeof data !== 'object') return []
  const o = data as Record<string, unknown>
  if (o.v !== DRAWINGS_STORAGE_VERSION || !Array.isArray(o.drawings)) return []
  const seen = new Set<string>()
  const out: Drawing[] = []
  for (const item of o.drawings.slice(0, MAX_DRAWINGS)) {
    const d = parseDrawing(item)
    if (d && !seen.has(d.id)) {
      seen.add(d.id)
      out.push(d)
    }
  }
  return out
}

export function loadDrawings(storage: Pick<Storage, 'getItem'> | null | undefined, key: string): Drawing[] {
  try {
    return deserializeDrawings(storage?.getItem(key))
  } catch {
    return []
  }
}

export function saveDrawings(storage: Pick<Storage, 'setItem' | 'removeItem'> | null | undefined, key: string, drawings: Drawing[]): void {
  try {
    if (drawings.length === 0) storage?.removeItem(key)
    else storage?.setItem(key, serializeDrawings(drawings))
  } catch {
    // Quota / private mode: drawings simply are not kept.
  }
}

// ── Undo stack ────────────────────────────────────────────────────────────

export interface DrawingHistory {
  past: Drawing[][]
  present: Drawing[]
}

export const MAX_UNDO = 100

export function createHistory(initial: Drawing[] = []): DrawingHistory {
  return { past: [], present: initial }
}

/** Records a new state (add, move, delete, clear). No-op when nothing changed. */
export function commitHistory(h: DrawingHistory, next: Drawing[]): DrawingHistory {
  if (next === h.present) return h
  const past = [...h.past, h.present]
  return { past: past.length > MAX_UNDO ? past.slice(past.length - MAX_UNDO) : past, present: next }
}

/** Steps back one action; no-op on an empty stack. */
export function undoHistory(h: DrawingHistory): DrawingHistory {
  if (h.past.length === 0) return h
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1] }
}

export function canUndo(h: DrawingHistory): boolean {
  return h.past.length > 0
}
