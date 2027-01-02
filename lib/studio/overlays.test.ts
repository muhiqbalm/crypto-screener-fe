import { describe, expect, it } from 'vitest'
import type { StudioLine } from '@/lib/api/types/studio'
import { WIB_SHIFT_S } from '@/lib/chart/candles'
import { isHistogramLine, isSegmentLine, legendEntries, linePoints, lineRuns, mergeOverlays, runMarkers, splitOverlays, tradeLevels } from './overlays'
import { lineColor } from '@/components/chart/overlay-series'
import { getChartTheme } from '@/lib/chart-theme'
import { runResponse } from './__fixtures__/catalog'

const T = 1_735_000_000
const line = (over: Partial<StudioLine>): StudioLine => ({ id: 'x', label: 'X', pane: 'price', points: [], ...over })

describe('overlay lines', () => {
  it('turns null values into gaps and splits runs (Supertrend halves)', () => {
    const up = line({ label: 'Supertrend naik', points: [{ t: T, v: 1 }, { t: T + 1, v: 2 }, { t: T + 2, v: null }, { t: T + 3, v: 4 }] })
    expect(linePoints(up)).toEqual([
      { time: T + WIB_SHIFT_S, value: 1 },
      { time: T + 1 + WIB_SHIFT_S, value: 2 },
      { time: T + 2 + WIB_SHIFT_S },
      { time: T + 3 + WIB_SHIFT_S, value: 4 },
    ])
    expect(lineRuns(up).map((r) => r.length)).toEqual([2, 1])
  })

  it('splits price lines, 2-point structure levels and lower-pane groups', () => {
    const lines: StudioLine[] = [
      line({ id: 'ema_trend:200', label: 'EMA 200', points: [{ t: T, v: 1 }, { t: T + 1, v: 2 }, { t: T + 2, v: 3 }] }),
      line({ id: 'market_structure:3:10:20', label: 'BOS', points: [{ t: T + 20, v: 5 }, { t: T + 10, v: 5 }] }),
      line({ id: 'market_structure:3:12:22', label: 'CHoCH', points: [{ t: T + 12, v: 6 }, { t: T + 22, v: 6 }] }),
      line({ id: 'macd:12,9,26:macd', label: 'MACD', pane: 'lower', group: 'macd:12,9,26' }),
      line({ id: 'macd:12,9,26:hist', label: 'Histogram', pane: 'lower', group: 'macd:12,9,26' }),
      line({ id: 'rsi:14', label: 'RSI 14', pane: 'lower', group: 'rsi:14' }),
      line({ id: 'cci:20', label: 'CCI', pane: 'lower' }),
    ]
    const { priceLines, segments, lowerGroups } = splitOverlays(lines)
    expect(priceLines.map((l) => l.id)).toEqual(['ema_trend:200'])
    expect(segments).toHaveLength(2)
    expect(segments[0]).toMatchObject({ label: 'BOS', t1: T + 10, t2: T + 20, price: 5 })
    expect(lowerGroups.map((g) => [g.key, g.lines.length])).toEqual([
      ['macd:12,9,26', 2],
      ['rsi:14', 1],
      ['cci:20', 1],
    ])
    expect(isHistogramLine(lines[4])).toBe(true)
    expect(isSegmentLine(line({ points: [{ t: T, v: 1 }, { t: T + 1, v: 2 }] }))).toBe(false)
  })

  it('colours up/down lines with the candle colours and dedupes the legend', () => {
    const theme = getChartTheme(true)
    expect(lineColor(line({ label: 'Supertrend naik' }), 0, theme)).toBe(theme.up)
    expect(lineColor(line({ label: 'Supertrend turun' }), 0, theme)).toBe(theme.down)
    expect(lineColor(line({ label: 'EMA 200' }), 0, theme)).toBe(theme.lines[0])
    expect(lineColor(line({ label: 'EMA 200' }), 0, getChartTheme(false))).toBe(getChartTheme(false).lines[0])
    const ls = [line({ label: 'BB' }), line({ label: 'BB' }), line({ label: 'EMA' })]
    expect(legendEntries(ls, () => '#fff').map((e) => e.label)).toEqual(['BB', 'EMA'])
  })

  it('builds entry / SL / TP levels for a picked trade (no TP when null)', () => {
    const t = { ...runResponse().trades[0], sl: 105, tp: 120 }
    const colors = { up: 'G', down: 'R', muted: 'M' }
    expect(tradeLevels(t, colors).map((s) => [s.label, s.price, s.color])).toEqual([
      ['Entry', 110, 'M'],
      ['SL', 105, 'R'],
      ['TP', 120, 'G'],
    ])
    expect(tradeLevels({ ...t, tp: null }, colors).map((s) => s.label)).toEqual(['Entry', 'SL'])
  })
})

describe('strategy run on the market chart', () => {
  const C = { up: 'G', down: 'R', muted: 'M' }
  const times = [T, T + 100, T + 200, T + 300]

  it('snaps run markers to the chart candles, keeps their look, and counts the ones outside', () => {
    const { markers, dropped } = runMarkers(
      [
        { t: T + 200, kind: 'exit_tp', price: 1, text: 'TP' },
        { t: T + 100, kind: 'entry_long', price: 1, text: 'L' },
        { t: T - 400, kind: 'entry_short', price: 1, text: 'S' },
        { t: T + 300, kind: 'exit_sl', price: 1, text: 'SL' },
        { t: T + 9000, kind: 'exit_other', price: 1, text: 'X' },
      ],
      times,
      C,
    )
    expect(dropped).toBe(2)
    expect(markers).toEqual([
      { time: T + 100, position: 'belowBar', shape: 'arrowUp', color: 'G', text: 'L' },
      { time: T + 200, position: 'aboveBar', shape: 'circle', color: 'G', text: 'TP' },
      { time: T + 300, position: 'belowBar', shape: 'square', color: 'R', text: 'SL' },
    ])
  })

  it('merges indicator and run overlays, null when neither is there', () => {
    const a = { lines: [line({ id: 'a' })], boxes: [] }
    const b = { lines: [line({ id: 'b' })], boxes: [] }
    expect(mergeOverlays(null, undefined)).toBeNull()
    expect(mergeOverlays(a, null)).toBe(a)
    expect(mergeOverlays(a, b)?.lines.map((l) => l.id)).toEqual(['a', 'b'])
  })
})
