'use client'

import { useEffect, useMemo, useRef } from 'react'
import { createChart, type IChartApi, type SeriesMarker, type Time } from 'lightweight-charts'
import { useTheme } from 'next-themes'
import { getChartTheme } from '@/lib/chart-theme'
import { toChartTime } from '@/lib/chart/candles'
import type { StudioLine, StudioMarker, StudioRunResponse, StudioTrade } from '@/lib/api/types/studio'
import { legendEntries, splitOverlays, tradeLevels } from '@/lib/studio/overlays'
import { timeToLogical } from '@/lib/chart/drawings/anchor'
import { BoxesPrimitive, DrawingsPrimitive } from '@/components/chart/primitives'
import { DrawingToolbar } from '@/components/chart/drawings/DrawingToolbar'
import { useDrawingTools } from '@/components/chart/drawings/useDrawingTools'
import {
  addLineRuns,
  axisLabelLength,
  baseChartOptions,
  fillLowerPane,
  lineColor,
  syncLogicalRanges,
  timeScaleOptions,
} from '@/components/chart/overlay-series'

export { LINE_COLORS, lineColor } from '@/components/chart/overlay-series'

export interface ChartFocus {
  t: number
  /** Changes on every click so the same trade can be focused twice. */
  nonce: number
  /** Picked trade: its entry / SL / TP levels are highlighted. */
  trade?: StudioTrade
}

/** Run markers → lightweight-charts markers, snapped to candle times and sorted (setMarkers needs order). */
export function chartMarkers(markers: StudioMarker[], times: number[], colors: { up: string; down: string; muted: string }): SeriesMarker<Time>[] {
  return markers
    .map((m) => {
      const l = timeToLogical(times, m.t)
      const i = l === null ? -1 : Math.round(l)
      if (i < 0 || i >= times.length) return null
      const t = toChartTime(times[i]) as Time
      switch (m.kind) {
        case 'entry_long':
          return { time: t, position: 'belowBar', shape: 'arrowUp', color: colors.up, text: m.text } as SeriesMarker<Time>
        case 'entry_short':
          return { time: t, position: 'aboveBar', shape: 'arrowDown', color: colors.down, text: m.text } as SeriesMarker<Time>
        case 'exit_tp':
          return { time: t, position: 'aboveBar', shape: 'circle', color: colors.up, text: m.text } as SeriesMarker<Time>
        case 'exit_sl':
          return { time: t, position: 'belowBar', shape: 'square', color: colors.down, text: m.text } as SeriesMarker<Time>
        default:
          return { time: t, position: 'aboveBar', shape: 'circle', color: colors.muted, text: m.text } as SeriesMarker<Time>
      }
    })
    .filter((m): m is SeriesMarker<Time> => m !== null)
    .sort((a, b) => Number(a.time) - Number(b.time))
}

/**
 * Studio chart: candles + overlay lines (price pane) + OB/FVG boxes + entry /
 * exit markers, structure levels, lower panes (one per indicator group: RSI,
 * MACD…) as extra charts synced on the logical range, and TradingView-style
 * drawings (left toolbar).
 */
export function StudioChart({
  result,
  focus,
  storageKey,
}: {
  result: StudioRunResponse
  focus: ChartFocus | null
  /** localStorage key of the drawings (user + symbol + timeframe). */
  storageKey: string
}) {
  const { resolvedTheme } = useTheme()
  const isDark = resolvedTheme !== 'light'
  const wrapRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLDivElement>(null)
  const lowerRefs = useRef<(HTMLDivElement | null)[]>([])
  const boxesRef = useRef<BoxesPrimitive | null>(null)
  const chartRef = useRef<IChartApi | null>(null)

  const times = useMemo(() => result.candles.map((c) => c.t), [result])
  const { priceLines, segments, lowerGroups } = useMemo(() => splitOverlays(result.overlays.lines), [result])
  const theme = getChartTheme(isDark)
  const priceColor = (i: number) => lineColor(priceLines[i], i, theme.up, theme.down)
  const lowerColor = (g: number, i: number) => lineColor(lowerGroups[g].lines[i], i + g + 1, theme.up, theme.down)

  const timesRef = useRef<readonly number[]>(times)
  useEffect(() => {
    timesRef.current = times
  }, [times])
  const tools = useDrawingTools({ storageKey, getTimes: () => timesRef.current, wrapRef })
  const { attach } = tools

  // ── Create charts, data, overlays ─────────────────────────────────────
  useEffect(() => {
    const mainEl = mainRef.current
    if (!mainEl || result.candles.length === 0) return
    const theme = getChartTheme(isDark)
    const lowerEls = lowerGroups.map((_, i) => lowerRefs.current[i]).filter((el): el is HTMLDivElement => Boolean(el))
    const colorOf = (l: StudioLine, i: number) => lineColor(l, i, theme.up, theme.down)

    // Same label width on every price axis, so the panes line up bar for bar.
    const labelLen = axisLabelLength(
      result.candles.flatMap((c) => [c.h, c.l]),
      lowerGroups.flatMap((g) => g.lines.flatMap((l) => l.points.slice(-300).map((p) => p.v))),
    )
    const base = baseChartOptions(theme, { daily: () => result.timeframe === '1d', labelLen })
    const timeScale = (visible: boolean) => timeScaleOptions(theme, visible)

    const chart = createChart(mainEl, { ...base, timeScale: timeScale(lowerEls.length === 0) })
    const series = chart.addCandlestickSeries({
      upColor: theme.up,
      downColor: theme.down,
      borderUpColor: theme.up,
      borderDownColor: theme.down,
      wickUpColor: theme.up,
      wickDownColor: theme.down,
    })
    series.setData(
      result.candles.map((c) => ({ time: toChartTime(c.t) as Time, open: c.o, high: c.h, low: c.l, close: c.c })),
    )
    series.setMarkers(chartMarkers(result.overlays.markers, times, { up: theme.up, down: theme.down, muted: theme.text }))

    priceLines.forEach((l, i) => addLineRuns(chart, l, colorOf(l, i), false))

    const boxes = new BoxesPrimitive({ bull: theme.up, bear: theme.down, zone: '#38bdf8', text: theme.text })
    series.attachPrimitive(boxes)
    boxes.setData(result.overlays.boxes, segments, times)

    const drawPrim = new DrawingsPrimitive(isDark ? '#18181b' : '#ffffff')
    series.attachPrimitive(drawPrim)
    drawPrim.setTimes(times)

    chartRef.current = chart
    boxesRef.current = boxes
    const detach = attach(chart, drawPrim, mainEl)

    // Lower panes: one chart per indicator group, same bars (whitespace series), synced logical range.
    const lowers: IChartApi[] = lowerEls.map((el, g) => {
      const lc = createChart(el, { ...base, timeScale: timeScale(g === lowerEls.length - 1) })
      fillLowerPane(lc, lowerGroups[g], times, theme, (l, i) => colorOf(l, i + g + 1))
      return lc
    })
    const unsync = syncLogicalRanges([chart, ...lowers])

    // Show the last ~150 bars, like a trading chart (the rest is a scroll away).
    const n = result.candles.length
    chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 150), to: n + 3 })

    return () => {
      unsync()
      detach()
      lowers.forEach((lc) => lc.remove())
      chart.remove()
      chartRef.current = null
      boxesRef.current = null
    }
  }, [result, isDark, times, priceLines, segments, lowerGroups, attach])

  // Entry / SL / TP of the picked trade (re-applied after the chart is recreated).
  useEffect(() => {
    const t = getChartTheme(isDark)
    boxesRef.current?.setHighlight(focus?.trade ? tradeLevels(focus.trade, { up: t.up, down: t.down, muted: t.text }) : [])
  }, [focus, result, isDark])

  // Centre the chart on a trade picked in the trade list.
  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !focus) return
    const l = timeToLogical(times, focus.t)
    if (l === null) return
    const cur = chart.timeScale().getVisibleLogicalRange()
    const w = cur ? Math.max(40, cur.to - cur.from) : 120
    chart.timeScale().setVisibleLogicalRange({ from: l - w / 2, to: l + w / 2 })
  }, [focus, times])

  const { status, tool } = tools

  return (
    <div
      ref={wrapRef}
      role="group"
      tabIndex={0}
      onKeyDown={tools.onKeyDown}
      onPointerDown={() => wrapRef.current?.focus({ preventScroll: true })}
      aria-label={`Chart ${result.symbol} ${result.timeframe}. Alat gambar di kiri; Esc batal, Delete hapus, Ctrl atau Cmd+Z urungkan.`}
      className="flex overflow-hidden rounded-2xl border border-border bg-background/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <DrawingToolbar {...tools.toolbar} />
      <div className="relative min-w-0 flex-1">
        <div
          ref={mainRef}
          role="img"
          aria-label={`Candle ${result.symbol} ${result.timeframe} dengan garis indikator, zona dan tanda entry/exit`}
          className="h-[360px] w-full sm:h-[460px]"
          style={{ cursor: tool === 'cursor' ? undefined : 'crosshair' }}
        />
        {lowerGroups.map((g, gi) => (
          <div key={g.key} className="relative border-t border-border/60">
            <div
              ref={(el) => {
                lowerRefs.current[gi] = el
              }}
              role="img"
              aria-label={`Panel bawah: ${g.lines.map((l) => l.label).join(', ')}`}
              className={gi === lowerGroups.length - 1 ? 'h-[150px] w-full sm:h-[170px]' : 'h-[120px] w-full sm:h-[140px]'}
            />
            <div className="pointer-events-none absolute left-2 top-1.5 flex flex-wrap gap-x-3 text-2xs" aria-hidden="true">
              {legendEntries(g.lines, (i) => lowerColor(gi, i)).map((e) => (
                <span key={e.label} className="inline-flex items-center gap-1.5 rounded-md bg-background/70 px-1.5 py-0.5 text-muted-foreground">
                  <span className="h-0.5 w-3 rounded" style={{ backgroundColor: e.color }} />
                  {e.label}
                </span>
              ))}
            </div>
          </div>
        ))}
        <div className="pointer-events-none absolute left-2 top-2 flex max-w-[80%] flex-wrap gap-x-3 gap-y-1 text-2xs">
          {[
            ...legendEntries(priceLines, priceColor),
            ...Array.from(new Map(segments.map((sg) => [sg.label, { label: sg.label, color: sg.color }])).values()),
          ].map((e) => (
            <span key={e.label} className="inline-flex items-center gap-1.5 rounded-md bg-background/70 px-1.5 py-0.5 text-muted-foreground">
              <span className="h-0.5 w-3 rounded" style={{ backgroundColor: e.color }} aria-hidden="true" />
              {e.label}
            </span>
          ))}
        </div>
        <p aria-live="polite" className="sr-only">
          {status ?? ''}
        </p>
        {status && (
          <div className="pointer-events-none absolute bottom-10 left-1/2 max-w-[90%] -translate-x-1/2 rounded-full border border-border bg-popover/95 px-3 py-1.5 text-center text-2xs text-foreground shadow">
            {status}
          </div>
        )}
      </div>
    </div>
  )
}
