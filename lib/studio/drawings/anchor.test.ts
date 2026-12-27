import { describe, expect, it } from 'vitest'
import {
  anchorToPixel,
  barStep,
  distToSegment,
  extendRay,
  fibPrice,
  hitTestDrawings,
  logicalToTime,
  moveDrawing,
  pixelToAnchor,
  timeToLogical,
  type ChartCoords,
} from './anchor'
import type { Drawing } from './model'

const STEP = 3600
const T0 = 1_735_000_000
const times = Array.from({ length: 10 }, (_, i) => T0 + i * STEP)

/** Fake chart: 10 px per bar starting at x=5, price 100 at y=200, 2 px per price unit. */
const api: ChartCoords = {
  coordinateToLogical: (x) => (x - 5) / 10,
  logicalToCoordinate: (l) => 5 + l * 10,
  coordinateToPrice: (y) => 100 + (200 - y) / 2,
  priceToCoordinate: (p) => 200 - (p - 100) * 2,
}

describe('time ⇄ logical', () => {
  it('finds exact and nearest bars and extrapolates outside the data', () => {
    expect(barStep(times)).toBe(STEP)
    expect(timeToLogical(times, T0 + 3 * STEP)).toBe(3)
    expect(timeToLogical(times, T0 + 3 * STEP + 1000)).toBe(3)
    expect(timeToLogical(times, T0 + 3 * STEP + 2500)).toBe(4)
    expect(timeToLogical(times, T0 + 12 * STEP)).toBe(12)
    expect(timeToLogical(times, T0 - 2 * STEP)).toBe(-2)
    expect(timeToLogical([], T0)).toBeNull()
  })

  it('snaps a logical position to a candle time, extrapolating into the future', () => {
    expect(logicalToTime(times, 3.4)).toBe(T0 + 3 * STEP)
    expect(logicalToTime(times, 3.6)).toBe(T0 + 4 * STEP)
    expect(logicalToTime(times, 11.2)).toBe(T0 + 11 * STEP)
    expect(logicalToTime(times, -1)).toBe(T0 - STEP)
  })
})

describe('pixel ⇄ anchor', () => {
  it('snaps the time to a candle and keeps the exact price', () => {
    expect(pixelToAnchor(api, times, 37, 180)).toEqual({ t: T0 + 3 * STEP, p: 110 })
    expect(anchorToPixel(api, times, { t: T0 + 3 * STEP, p: 110 })).toEqual({ x: 35, y: 180 })
  })

  it('stays anchored when the view changes (pan = different mapping)', () => {
    const a = pixelToAnchor(api, times, 37, 180)!
    const panned: ChartCoords = { ...api, logicalToCoordinate: (l) => -95 + l * 10, coordinateToLogical: (x) => (x + 95) / 10 }
    expect(anchorToPixel(panned, times, a)).toEqual({ x: -65, y: 180 })
    expect(pixelToAnchor(panned, times, -65, 180)).toEqual(a)
  })

  it('returns null when the chart cannot map a point', () => {
    const blind: ChartCoords = { ...api, coordinateToPrice: () => null }
    expect(pixelToAnchor(blind, times, 10, 10)).toBeNull()
  })

  it('moves a drawing whole by a pixel delta, re-snapping to bars', () => {
    const d: Drawing = { id: 'x', type: 'trend', color: '#38bdf8', points: [{ t: T0, p: 100 }, { t: T0 + 2 * STEP, p: 104 }] }
    const moved = moveDrawing(api, times, d, 21, -10)
    expect(moved.points).toEqual([
      { t: T0 + 2 * STEP, p: 105 },
      { t: T0 + 4 * STEP, p: 109 },
    ])
  })
})

describe('geometry', () => {
  it('measures distance to segments and rays and extends rays to the edge', () => {
    expect(distToSegment({ x: 5, y: 5 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5)
    expect(distToSegment({ x: 20, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(10)
    expect(distToSegment({ x: 20, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 }, true)).toBe(0)
    expect(extendRay({ x: 0, y: 0 }, { x: 10, y: 5 }, 100)).toEqual({ x: 100, y: 50 })
  })

  it('places Fibonacci levels from the end point (0) to the start (1)', () => {
    const s = { t: T0, p: 200 }
    const e = { t: T0 + STEP, p: 100 }
    expect(fibPrice(s, e, 0)).toBe(100)
    expect(fibPrice(s, e, 1)).toBe(200)
    expect(fibPrice(s, e, 0.618)).toBeCloseTo(161.8)
  })

  it('hit-tests bodies, and handles only on the selected drawing', () => {
    const toPx = (a: { t: number; p: number }) => anchorToPixel(api, times, a)
    const line: Drawing = { id: 'l', type: 'trend', color: '#38bdf8', points: [{ t: T0, p: 100 }, { t: T0 + 4 * STEP, p: 100 }] }
    const h: Drawing = { id: 'h', type: 'hline', color: '#38bdf8', points: [{ t: T0, p: 120 }] }
    expect(hitTestDrawings([line, h], toPx, { x: 25, y: 202 }, null)).toEqual({ id: 'l', part: 'body' })
    expect(hitTestDrawings([line, h], toPx, { x: 300, y: 160 }, null)).toEqual({ id: 'h', part: 'body' })
    expect(hitTestDrawings([line, h], toPx, { x: 5, y: 200 }, null)).toEqual({ id: 'l', part: 'body' })
    expect(hitTestDrawings([line, h], toPx, { x: 5, y: 200 }, 'l')).toEqual({ id: 'l', part: 'handle', index: 0 })
    expect(hitTestDrawings([line, h], toPx, { x: 25, y: 260 }, null)).toBeNull()
  })
})
