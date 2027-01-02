/**
 * Studio overlay lines → lightweight-charts series for the /chart page: the
 * indicator menu and a quick strategy run draw their lines the same way.
 */
import { ColorType, CrosshairMode, type IChartApi, type ISeriesApi, type LogicalRange, type Time } from 'lightweight-charts'
import type { StudioLine } from '@/lib/api/types/studio'
import type { ChartTheme } from '@/lib/chart-theme'
import { axisPrice, chartTickLabel, chartTimeLabel, toChartTime } from '@/lib/chart/candles'
import { isHistogramLine, linePoints, lineRuns, type LowerGroup } from '@/lib/studio/overlays'
import { withAlpha } from './primitives'

export const FIGURE_SPACE = '\u2007'
/**
 * Width every price axis reserves per character (12px system font), plus its padding. Digits in
 * the system font are not all equally wide, so without a shared minimum the panes under the
 * main chart would end a few pixels apart and their bars would not line up.
 */
const AXIS_CHAR_PX = 7.6
const AXIS_PAD_PX = 18
export const axisMinWidth = (labelLen: number) => Math.ceil(labelLen * AXIS_CHAR_PX + AXIS_PAD_PX)

/**
 * Common options of a main / lower-pane chart: transparent background, WIB
 * crosshair time, exchange-style prices padded to `labelLen` characters so every
 * pane's price axis has the same width and the bars line up.
 */
export function baseChartOptions(theme: ChartTheme, opts: { daily: () => boolean; labelLen: number | (() => number) }) {
  const len = opts.labelLen
  const pad = (s: string) => s.padStart(typeof len === 'function' ? len() : len, FIGURE_SPACE)
  return {
    autoSize: true,
    layout: {
      background: { type: ColorType.Solid, color: 'transparent' },
      textColor: theme.text,
      fontFamily: theme.fontFamily,
      fontSize: 12,
    },
    grid: { vertLines: { color: theme.grid }, horzLines: { color: theme.grid } },
    crosshair: {
      mode: CrosshairMode.Normal,
      vertLine: { color: theme.crosshair, labelBackgroundColor: theme.labelBg },
      horzLine: { color: theme.crosshair, labelBackgroundColor: theme.labelBg },
    },
    rightPriceScale: { borderColor: theme.border, minimumWidth: axisMinWidth(typeof len === 'function' ? len() : len) },
    localization: {
      timeFormatter: (t: Time) => `${chartTimeLabel(Number(t), opts.daily())} WIB`,
      priceFormatter: (v: number) => pad(axisPrice(v)),
    },
  }
}

/** Time axis options; only the bottom chart of a stack shows it. */
export function timeScaleOptions(theme: ChartTheme, visible: boolean) {
  return {
    borderColor: theme.border,
    timeVisible: true,
    secondsVisible: false,
    visible,
    tickMarkFormatter: (t: Time, type: number) => chartTickLabel(Number(t), type),
  }
}

/** Longest price-axis label among candle highs / lows and lower-pane values (min 6). */
export function axisLabelLength(prices: readonly number[], lowerValues: readonly (number | null)[]): number {
  let n = 6
  for (const v of prices) if (Number.isFinite(v)) n = Math.max(n, axisPrice(v).length)
  for (const v of lowerValues) if (typeof v === 'number' && Number.isFinite(v)) n = Math.max(n, axisPrice(v).length)
  return n
}

/** Supertrend "naik" / "turun" (and other up/down pairs) take the candle colours; the rest the palette. */
export function lineColor(line: StudioLine, index: number, theme: ChartTheme): string {
  if (/\b(naik|bullish|up)\b/i.test(line.label)) return theme.up
  if (/\b(turun|bearish|down)\b/i.test(line.label)) return theme.down
  return theme.lines[index % theme.lines.length]
}

/** One line series per contiguous stretch (4.2 draws straight across whitespace). */
export function addLineRuns(chart: IChartApi, line: StudioLine, color: string, lastValueVisible: boolean): ISeriesApi<'Line'>[] {
  return lineRuns(line).map((run) => {
    const s = chart.addLineSeries({ color, lineWidth: 2, priceLineVisible: false, lastValueVisible, crosshairMarkerVisible: false, title: '' })
    s.setData(run as Parameters<typeof s.setData>[0])
    return s
  })
}

/**
 * Fill one lower pane (RSI, MACD, ADX…): a hidden whitespace series on every
 * candle time keeps the bars aligned with the main chart, then the group's
 * lines (MACD histogram as bars coloured by sign). Returns the whitespace
 * series so live candles can extend it.
 */
export function fillLowerPane(
  chart: IChartApi,
  group: LowerGroup,
  times: readonly number[],
  theme: Pick<ChartTheme, 'up' | 'down'>,
  colorOf: (line: StudioLine, i: number) => string,
): ISeriesApi<'Line'> {
  const ws = chart.addLineSeries({ visible: false, priceLineVisible: false, lastValueVisible: false })
  ws.setData(times.map((t) => ({ time: toChartTime(t) as Time })))
  group.lines.forEach((l, i) => {
    if (isHistogramLine(l)) {
      const h = chart.addHistogramSeries({ priceLineVisible: false, lastValueVisible: false, base: 0 })
      h.setData(
        linePoints(l).map((p) =>
          p.value === undefined
            ? { time: p.time as Time }
            : { time: p.time as Time, value: p.value, color: withAlpha(p.value >= 0 ? theme.up : theme.down, 0.55) },
        ),
      )
      return
    }
    addLineRuns(chart, l, colorOf(l, i), true)
  })
  return ws
}

/** Keep the visible logical range of several charts in step; returns the unsubscribe. */
export function syncLogicalRanges(charts: IChartApi[]): () => void {
  if (charts.length < 2) return () => {}
  let syncing = false
  const offs = charts.map((from) => {
    const h = (r: LogicalRange | null) => {
      if (!r || syncing) return
      syncing = true
      for (const to of charts) if (to !== from) to.timeScale().setVisibleLogicalRange(r)
      syncing = false
    }
    from.timeScale().subscribeVisibleLogicalRangeChange(h)
    return () => from.timeScale().unsubscribeVisibleLogicalRangeChange(h)
  })
  return () => offs.forEach((f) => f())
}

/**
 * Lines kept inside the chart's candle range: a line series point before the
 * first candle would stretch the time scale with empty bars. 2-point structure
 * levels are drawn by a primitive (no series), so they stay as they are.
 */
export function clipLinesToTimes(lines: StudioLine[], times: readonly number[]): StudioLine[] {
  if (times.length === 0) return []
  const first = times[0]
  return lines
    .map((l) => (l.pane !== 'lower' && l.points.length === 2 ? l : { ...l, points: l.points.filter((p) => p.t >= first) }))
    .filter((l) => l.points.length > 0)
}
