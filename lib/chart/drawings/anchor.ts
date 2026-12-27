/**
 * Pixel ⇄ (time, price) for chart drawings and overlay boxes, pure.
 *
 * Works on bar indices (lightweight-charts "logical" positions) rather than
 * chart times, so it is independent of the WIB display shift and also works
 * for points off-screen or right of the last candle (extrapolated with the
 * bar step). `ChartCoords` is the small slice of the chart API needed; the
 * component builds it from `chart.timeScale()` and the candle series.
 */
import type { Anchor, Drawing } from './model'
import { FIB_LEVELS } from './model'

export interface ChartCoords {
  coordinateToLogical(x: number): number | null
  logicalToCoordinate(logical: number): number | null
  coordinateToPrice(y: number): number | null
  priceToCoordinate(price: number): number | null
}

export interface Pt {
  x: number
  y: number
}

/** Bar step in seconds from the last two candles (null with fewer than 2). */
export function barStep(times: readonly number[]): number | null {
  if (times.length < 2) return null
  const s = times[times.length - 1] - times[times.length - 2]
  return s > 0 ? s : null
}

/**
 * Bar index of a time. Exact or nearest bar inside the data; before the
 * first / after the last bar the index is extrapolated by the bar step
 * (fractional values allowed).
 */
export function timeToLogical(times: readonly number[], t: number): number | null {
  const n = times.length
  if (n === 0) return null
  const step = barStep(times)
  if (t <= times[0]) return step ? (t - times[0]) / step : 0
  if (t >= times[n - 1]) return step ? n - 1 + (t - times[n - 1]) / step : n - 1
  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (times[mid] <= t) lo = mid
    else hi = mid
  }
  if (times[lo] === t) return lo
  return t - times[lo] <= times[hi] - t ? lo : hi
}

/** Time of the nearest bar to a logical index (snaps); extrapolated outside the data. */
export function logicalToTime(times: readonly number[], logical: number): number | null {
  const n = times.length
  if (n === 0 || !Number.isFinite(logical)) return null
  const i = Math.round(logical)
  if (i >= 0 && i < n) return times[i]
  const step = barStep(times)
  if (!step) return times[i < 0 ? 0 : n - 1]
  return i < 0 ? times[0] + i * step : times[n - 1] + (i - (n - 1)) * step
}

/** Pixel → anchor snapped to a candle time. null when the point is outside the price scale. */
export function pixelToAnchor(api: ChartCoords, times: readonly number[], x: number, y: number): Anchor | null {
  const logical = api.coordinateToLogical(x)
  const price = api.coordinateToPrice(y)
  if (logical === null || price === null || !Number.isFinite(price)) return null
  const t = logicalToTime(times, logical)
  return t === null ? null : { t, p: price }
}

/** Anchor → pixel. null when the chart cannot place it (no data yet). */
export function anchorToPixel(api: ChartCoords, times: readonly number[], a: Anchor): Pt | null {
  const logical = timeToLogical(times, a.t)
  if (logical === null) return null
  const x = api.logicalToCoordinate(logical)
  const y = api.priceToCoordinate(a.p)
  if (x === null || y === null) return null
  return { x, y }
}

/** Moves an anchor by a pixel delta (drag), re-snapping the time to a bar. */
export function shiftAnchor(api: ChartCoords, times: readonly number[], a: Anchor, dx: number, dy: number): Anchor | null {
  const p = anchorToPixel(api, times, a)
  if (!p) return null
  return pixelToAnchor(api, times, p.x + dx, p.y + dy)
}

// ── Geometry & hit-testing (pixel space) ──────────────────────────────────

export function distToSegment(p: Pt, a: Pt, b: Pt, ray = false): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y)
  let u = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2
  u = ray ? Math.max(0, u) : Math.max(0, Math.min(1, u))
  return Math.hypot(p.x - (a.x + u * dx), p.y - (a.y + u * dy))
}

/** End point of a ray from a through b, extended to `width` px on the x axis (or far along y if vertical). */
export function extendRay(a: Pt, b: Pt, width: number): Pt {
  const dx = b.x - a.x
  const dy = b.y - a.y
  if (dx === 0 && dy === 0) return b
  if (Math.abs(dx) < 1e-9) return { x: a.x, y: dy > 0 ? 1e5 : -1e5 }
  const targetX = dx > 0 ? Math.max(width, a.x) : Math.min(0, a.x)
  const k = (targetX - a.x) / dx
  return { x: targetX, y: a.y + k * dy }
}

/** Price of a Fibonacci level between the start (level 1) and the end point (level 0), TradingView style. */
export function fibPrice(start: Anchor, end: Anchor, level: number): number {
  return end.p + (start.p - end.p) * level
}

export const HANDLE_RADIUS = 6
export const HIT_TOLERANCE = 6

export type DrawingHit = { id: string; part: 'body' } | { id: string; part: 'handle'; index: number }

/**
 * Topmost drawing under a pixel (last drawn wins). Handles are only
 * hit-tested on the selected drawing, like TradingView.
 */
export function hitTestDrawings(
  drawings: readonly Drawing[],
  toPx: (a: Anchor) => Pt | null,
  p: Pt,
  selectedId: string | null,
): DrawingHit | null {
  for (let i = drawings.length - 1; i >= 0; i--) {
    const d = drawings[i]
    const pts = d.points.map(toPx)
    if (pts.some((q) => q === null)) continue
    const px = pts as Pt[]
    if (d.id === selectedId) {
      for (let h = 0; h < px.length; h++) {
        if (Math.hypot(p.x - px[h].x, p.y - px[h].y) <= HANDLE_RADIUS + 3) return { id: d.id, part: 'handle', index: h }
      }
    }
    if (hitBody(d, px, p, toPx)) return { id: d.id, part: 'body' }
  }
  return null
}

function hitBody(d: Drawing, px: Pt[], p: Pt, toPx: (a: Anchor) => Pt | null): boolean {
  const tol = HIT_TOLERANCE
  switch (d.type) {
    case 'trend':
      return distToSegment(p, px[0], px[1]) <= tol
    case 'ray':
      return distToSegment(p, px[0], px[1], true) <= tol
    case 'hline':
      return Math.abs(p.y - px[0].y) <= tol
    case 'hray':
      return p.x >= px[0].x - tol && Math.abs(p.y - px[0].y) <= tol
    case 'rect': {
      const x1 = Math.min(px[0].x, px[1].x) - tol
      const x2 = Math.max(px[0].x, px[1].x) + tol
      const y1 = Math.min(px[0].y, px[1].y) - tol
      const y2 = Math.max(px[0].y, px[1].y) + tol
      return p.x >= x1 && p.x <= x2 && p.y >= y1 && p.y <= y2
    }
    case 'fib': {
      const x1 = Math.min(px[0].x, px[1].x) - tol
      const x2 = Math.max(px[0].x, px[1].x) + tol
      if (p.x < x1 || p.x > x2) return false
      return FIB_LEVELS.some((lv) => {
        const q = toPx({ t: d.points[0].t, p: fibPrice(d.points[0], d.points[1], lv) })
        return q !== null && Math.abs(p.y - q.y) <= tol
      })
    }
    default:
      return false
  }
}

/** Drawing moved whole by a pixel delta (every anchor shifted and re-snapped). */
export function moveDrawing(api: ChartCoords, times: readonly number[], d: Drawing, dx: number, dy: number): Drawing {
  const pts = d.points.map((a) => shiftAnchor(api, times, a, dx, dy))
  if (pts.some((q) => q === null)) return d
  return { ...d, points: pts as Anchor[] }
}
