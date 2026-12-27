'use client'

import { useEffect, useRef, useCallback, useMemo } from 'react'
import {
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type CandlestickData,
  type SeriesMarker,
  type Time,
  LineStyle,
} from 'lightweight-charts'
import type { OverlayMarker, OverlayPriceLine } from '@/lib/lab/overlay'
import { useTheme } from 'next-themes'
import { getChartTheme } from '@/lib/chart-theme'
import { toChartTime } from '@/lib/chart/candles'
import { cn } from '@/lib/utils/cn'
import type { StudioBox, StudioLine } from '@/lib/api/types/studio'
import { legendEntries, splitOverlays, tradeLevels, type ChartFocus } from '@/lib/studio/overlays'
import { timeToLogical } from '@/lib/chart/drawings/anchor'
import { BoxesPrimitive, DrawingsPrimitive } from './primitives'
import { DrawingToolbar } from './drawings/DrawingToolbar'
import { useDrawingTools } from './drawings/useDrawingTools'
import {
  addLineRuns,
  axisLabelLength,
  baseChartOptions,
  clipLinesToTimes,
  fillLowerPane,
  lineColor,
  syncLogicalRanges,
  timeScaleOptions,
} from './overlay-series'

// ---------------------------------------------------------------------------
// REST: fetch historical klines from Binance
// ---------------------------------------------------------------------------

export interface Kline {
  time: number   // unix seconds
  open: number
  high: number
  low: number
  close: number
}

export type KlineSource = 'perp' | 'lab' | 'spot'

export const KLINE_SOURCE_LABEL: Record<KlineSource, string> = {
  perp: 'Binance Perp (USDⓈ-M)',
  lab: 'Binance Perp via server Lab',
  spot: 'Binance Spot (fallback)',
}

function parseBinanceKlines(raw: unknown[][]): Kline[] {
  return raw.map((k) => ({
    time:  Math.floor(Number(k[0]) / 1000),
    open:  parseFloat(k[1] as string),
    high:  parseFloat(k[2] as string),
    low:   parseFloat(k[3] as string),
    close: parseFloat(k[4] as string),
  }))
}

/**
 * Loads historical candles, preferring USD-M perpetual data (what the
 * strategies actually trade):
 *   1. fapi.binance.com (perp, direct)
 *   2. optional `labFallback` — perp klines proxied by the Lab backend
 *      (useful where fapi is blocked; admin only)
 *   3. spot (data-api.binance.vision, then api.binance.com) — labelled as
 *      fallback so the user knows the prices are NOT perp prices.
 */
export async function fetchChartKlines(
  symbol: string,
  interval: string,
  limit = 500,
  labFallback?: () => Promise<Kline[]>,
): Promise<{ klines: Kline[]; source: KlineSource }> {
  const sym = symbol.toUpperCase()
  try {
    const res = await fetch(`https://fapi.binance.com/fapi/v1/klines?symbol=${sym}&interval=${interval}&limit=${limit}`)
    if (res.ok) {
      const klines = parseBinanceKlines((await res.json()) as unknown[][])
      if (klines.length > 0) return { klines, source: 'perp' }
    }
  } catch {
    // fall through
  }

  if (labFallback) {
    try {
      const klines = await labFallback()
      if (klines.length > 0) return { klines, source: 'lab' }
    } catch {
      // fall through
    }
  }

  const spotEndpoints = [
    `https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=${interval}&limit=${limit}`,
    `https://api.binance.com/api/v3/klines?symbol=${sym}&interval=${interval}&limit=${limit}`,
  ]
  let lastError: Error | null = null
  for (const url of spotEndpoints) {
    try {
      const res = await fetch(url)
      if (res.ok) return { klines: parseBinanceKlines((await res.json()) as unknown[][]), source: 'spot' }
    } catch (err) {
      lastError = err as Error
    }
  }

  throw lastError ?? new Error('Gagal mengambil data candle dari Binance (perp maupun spot)')
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

/** Indicator drawings from POST /studio/overlays (closed bars only). */
export interface ChartIndicatorOverlays {
  lines: StudioLine[]
  boxes: StudioBox[]
}

interface TradingChartProps {
  symbol: string      // e.g. "BTCUSDT"
  interval: string    // e.g. "4h"
  klines: Kline[]
  /** Called when a new live tick arrives so the parent can update state */
  onTick?: (candle: Kline) => void
  /** Which feed the klines came from; picks the matching websocket. */
  source?: KlineSource
  /** Strategy overlay: entry/exit markers (times snapped to bar opens). */
  markers?: OverlayMarker[]
  /** Strategy overlay: horizontal lines (entry / SL / TP). */
  priceLines?: OverlayPriceLine[]
  /** Indicator menu: lines (price pane + lower panes), OB / FVG boxes, structure levels. */
  indicators?: ChartIndicatorOverlays | null
  /** localStorage key of the drawings (user + symbol + timeframe). */
  drawingsKey: string
  /** Strategy trade picked in the result list: centre the chart on it and highlight entry / SL / TP. */
  focus?: ChartFocus | null
  /** Small note in the legend corner (indicator loading / error). */
  indicatorNote?: string | null
  /** Height of the whole chart block (main pane + lower panes). */
  className?: string
}

const EMPTY_LINES: StudioLine[] = []
const EMPTY_BOXES: StudioBox[] = []

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

/**
 * Pasar → Chart: TradingView-style candle chart.
 *
 *   - live candles (Binance websocket) on a lightweight-charts candle series;
 *   - drawings with the left toolbar (one store per user + coin + timeframe);
 *   - indicator overlays (Studio blocks): price-pane lines, OB / FVG boxes and
 *     BOS / CHoCH / sweep levels, plus one lower pane per RSI / MACD / ADX group,
 *     synced bar for bar; a quick strategy run (Strategi tab) adds its zones and
 *     lines the same way;
 *   - strategy markers (quick run, Lab simulation) and price lines on top;
 *   - `focus`: a trade picked in the result list is centred and its levels highlighted.
 *
 * Candles are stored in real UTC seconds. The chart library prints whatever it is given as
 * UTC, so every time handed to it (history, websocket updates, markers) is shifted to WIB
 * with toChartTime(); the axis and crosshair then read as WIB wall-clock time.
 */
export function TradingChart({
  symbol,
  interval,
  klines,
  onTick,
  source = 'spot',
  markers,
  priceLines,
  indicators,
  drawingsKey,
  indicatorNote,
  focus,
  className,
}: TradingChartProps) {
  const wrapRef      = useRef<HTMLDivElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const lowerRefs    = useRef<(HTMLDivElement | null)[]>([])
  const chartRef     = useRef<IChartApi | null>(null)
  const seriesRef    = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const boxesRef     = useRef<BoxesPrimitive | null>(null)
  const drawPrimRef  = useRef<DrawingsPrimitive | null>(null)
  const indicatorSeriesRef = useRef<ISeriesApi<'Line'>[]>([])
  const lowerWsRef   = useRef<ISeriesApi<'Line'>[]>([])
  const wsRef        = useRef<WebSocket | null>(null)
  const connectWsRef = useRef<() => void>(() => {})
  const priceLineRefs = useRef<IPriceLine[]>([])
  // Candle open times (UTC s) the drawings and boxes snap to; grows with live candles.
  const timesRef = useRef<number[]>([])
  const labelLenRef = useRef(6)
  // Read by the crosshair formatter (daily candles show the date only).
  const dailyRef = useRef(interval === '1d')
  useEffect(() => {
    dailyRef.current = interval === '1d'
  }, [interval])

  const { resolvedTheme } = useTheme()
  const isDark = resolvedTheme !== 'light'
  const theme = getChartTheme(isDark)

  const times = useMemo(() => klines.map((k) => k.time), [klines])
  const ind = useMemo(() => {
    const lines = clipLinesToTimes(indicators?.lines ?? EMPTY_LINES, times)
    return { ...splitOverlays(lines), boxes: indicators?.boxes ?? EMPTY_BOXES }
  }, [indicators, times])
  const { priceLines: indLines, segments, lowerGroups, boxes } = ind

  const tools = useDrawingTools({ storageKey: drawingsKey, getTimes: () => timesRef.current, wrapRef })
  const { attach } = tools

  // ── Create / destroy chart ────────────────────────────────────────────────
  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const colors = getChartTheme(isDark)

    const chart = createChart(el, {
      ...baseChartOptions(colors, { daily: () => dailyRef.current, labelLen: () => labelLenRef.current }),
      timeScale: timeScaleOptions(colors, true),
      handleScroll: true,
      handleScale: true,
    })

    const series = chart.addCandlestickSeries({
      upColor:          colors.up,
      downColor:        colors.down,
      borderUpColor:    colors.up,
      borderDownColor:  colors.down,
      wickUpColor:      colors.up,
      wickDownColor:    colors.down,
    })
    const boxesPrim = new BoxesPrimitive({ bull: colors.up, bear: colors.down, zone: '#38bdf8', text: colors.text })
    series.attachPrimitive(boxesPrim)
    const drawPrim = new DrawingsPrimitive(isDark ? '#18181b' : '#ffffff')
    series.attachPrimitive(drawPrim)

    chartRef.current  = chart
    seriesRef.current = series
    boxesRef.current = boxesPrim
    drawPrimRef.current = drawPrim
    const detach = attach(chart, drawPrim, el)

    return () => {
      detach()
      chart.remove()
      chartRef.current  = null
      seriesRef.current = null
      boxesRef.current = null
      drawPrimRef.current = null
      indicatorSeriesRef.current = []
      priceLineRefs.current = []
    }
  }, [isDark, attach])   // recreate chart when theme changes

  // ── Load historical data ──
  // (isDark in deps: the chart is recreated on theme change, so data and
  // overlays must be re-applied to the new series; effects run in order.)
  useEffect(() => {
    if (!seriesRef.current || klines.length === 0) return
    const data: CandlestickData<Time>[] = klines.map((k) => ({
      time:  toChartTime(k.time) as Time,
      open:  k.open,
      high:  k.high,
      low:   k.low,
      close: k.close,
    }))
    seriesRef.current.setData(data)
    timesRef.current = klines.map((k) => k.time)
    drawPrimRef.current?.setTimes(timesRef.current)
    // Like a trading chart: the last ~150 candles, the rest a scroll away.
    const n = klines.length
    chartRef.current?.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 150), to: n + 4 })
  }, [klines, isDark])

  // ── Indicator overlays on the price pane: lines, boxes, structure levels ──
  useEffect(() => {
    const chart = chartRef.current
    if (!chart) return
    const colors = getChartTheme(isDark)
    for (const s of indicatorSeriesRef.current) chart.removeSeries(s)
    indicatorSeriesRef.current = indLines.flatMap((l, i) => addLineRuns(chart, l, lineColor(l, i, colors.up, colors.down), false))
    boxesRef.current?.setData(boxes, segments, timesRef.current)
  }, [indLines, boxes, segments, klines, isDark])

  // ── Lower panes (RSI, MACD, ADX…): one chart per group, synced on the logical range ──
  useEffect(() => {
    const main = chartRef.current
    if (!main) return
    const colors = getChartTheme(isDark)
    const els = lowerGroups.map((_, i) => lowerRefs.current[i]).filter((el): el is HTMLDivElement => Boolean(el))
    // Same label width on every price axis so the panes line up bar for bar.
    labelLenRef.current = axisLabelLength(
      klines.flatMap((k) => [k.high, k.low]),
      lowerGroups.flatMap((g) => g.lines.flatMap((l) => l.points.slice(-300).map((p) => p.v))),
    )
    const base = baseChartOptions(colors, { daily: () => dailyRef.current, labelLen: () => labelLenRef.current })
    main.applyOptions({ localization: base.localization, timeScale: { visible: els.length === 0 } })
    const lowers = els.map((el, g) => {
      const lc = createChart(el, { ...base, timeScale: timeScaleOptions(colors, g === els.length - 1) })
      const ws = fillLowerPane(lc, lowerGroups[g], timesRef.current, colors, (l, i) => lineColor(l, i + g + 1, colors.up, colors.down))
      return { lc, ws }
    })
    lowerWsRef.current = lowers.map((x) => x.ws)
    const unsync = syncLogicalRanges([main, ...lowers.map((x) => x.lc)])
    const r = main.timeScale().getVisibleLogicalRange()
    if (r) for (const { lc } of lowers) lc.timeScale().setVisibleLogicalRange(r)
    return () => {
      unsync()
      lowerWsRef.current = []
      lowers.forEach(({ lc }) => lc.remove())
      if (chartRef.current === main) main.applyOptions({ timeScale: { visible: true } })
    }
  }, [lowerGroups, klines, isDark])

  // ── Strategy overlay: markers ─────────────────────────────────────────────
  useEffect(() => {
    const series = seriesRef.current
    if (!series) return
    const m: SeriesMarker<Time>[] = (markers ?? []).map((x) => ({
      time: toChartTime(x.time) as Time,
      position: x.position,
      color: x.color,
      shape: x.shape,
      text: x.text,
    }))
    series.setMarkers(m)
  }, [markers, klines, isDark])

  // ── Strategy overlay: price lines ─────────────────────────────────────────
  useEffect(() => {
    const series = seriesRef.current
    if (!series) return
    for (const l of priceLineRefs.current) series.removePriceLine(l)
    priceLineRefs.current = (priceLines ?? [])
      .filter((l) => Number.isFinite(l.price))
      .map((l) =>
        series.createPriceLine({
          price: l.price,
          color: l.color,
          lineWidth: 1,
          lineStyle: l.dashed ? LineStyle.Dashed : LineStyle.Solid,
          axisLabelVisible: true,
          title: l.title,
        }),
      )
  }, [priceLines, isDark])

  // ── Picked trade: entry / SL / TP highlight (re-applied after the chart is recreated) ──
  useEffect(() => {
    const t = getChartTheme(isDark)
    boxesRef.current?.setHighlight(focus?.trade ? tradeLevels(focus.trade, { up: t.up, down: t.down, muted: t.text }) : [])
  }, [focus, klines, isDark])

  // ── Picked trade: centre the chart on its entry candle ──
  useEffect(() => {
    const chart = chartRef.current
    if (!chart || !focus) return
    const l = timeToLogical(timesRef.current, focus.t)
    // Older than the loaded candles: nothing to scroll to (the caller explains it).
    if (l === null || l < 0) return
    const cur = chart.timeScale().getVisibleLogicalRange()
    const w = cur ? Math.max(40, cur.to - cur.from) : 120
    chart.timeScale().setVisibleLogicalRange({ from: l - w / 2, to: l + w / 2 })
  }, [focus])

  // ── WebSocket live feed ───────────────────────────────────────────────────
  const connectWs = useCallback(() => {
    if (wsRef.current) {
      wsRef.current.close()
      wsRef.current = null
    }

    const stream = `${symbol.toLowerCase()}@kline_${interval}`
    // Perp candles (direct or via Lab) stream from USD-M futures; spot
    // fallback uses Binance Vision, which works where stream.binance.com is blocked.
    const url =
      source === 'spot'
        ? `wss://data-stream.binance.vision/ws/${stream}`
        : `wss://fstream.binance.com/ws/${stream}`
    const ws = new WebSocket(url)

    ws.onmessage = (event: MessageEvent) => {
      try {
        const msg = JSON.parse(event.data as string) as {
          k: {
            t: number; o: string; h: string; l: string; c: string; x: boolean
          }
        }
        const k = msg.k
        const candle: Kline = {
          time:  Math.floor(k.t / 1000),
          open:  parseFloat(k.o),
          high:  parseFloat(k.h),
          low:   parseFloat(k.l),
          close: parseFloat(k.c),
        }
        seriesRef.current?.update({
          time:  toChartTime(candle.time) as Time,
          open:  candle.open,
          high:  candle.high,
          low:   candle.low,
          close: candle.close,
        })
        // A new candle: drawings, boxes and lower panes get the new bar too.
        const ts = timesRef.current
        if (ts.length > 0 && candle.time > ts[ts.length - 1]) {
          timesRef.current = [...ts, candle.time]
          drawPrimRef.current?.setTimes(timesRef.current)
          boxesRef.current?.setTimes(timesRef.current)
          for (const w of lowerWsRef.current) w.update({ time: toChartTime(candle.time) as Time })
        }
        onTick?.(candle)
      } catch {
        // ignore malformed frames
      }
    }

    ws.onerror = () => ws.close()
    ws.onclose = () => {
      // Auto-reconnect after 3 s if component is still mounted
      setTimeout(() => {
        if (wsRef.current === ws) connectWsRef.current()
      }, 3000)
    }

    wsRef.current = ws
  }, [symbol, interval, onTick, source])

  useEffect(() => {
    connectWsRef.current = connectWs
  }, [connectWs])

  useEffect(() => {
    connectWs()
    return () => {
      wsRef.current?.close()
      wsRef.current = null
    }
  }, [connectWs])

  const legend = [
    ...legendEntries(indLines, (i) => lineColor(indLines[i], i, theme.up, theme.down)),
    ...Array.from(new Map(segments.map((sg) => [sg.label, { label: sg.label, color: sg.color }])).values()),
  ]
  const { status, tool } = tools

  return (
    <div
      ref={wrapRef}
      role="group"
      tabIndex={0}
      onKeyDown={tools.onKeyDown}
      onPointerDown={() => wrapRef.current?.focus({ preventScroll: true })}
      aria-label={`Chart ${symbol} ${interval}. Alat gambar di kiri; Esc batal, Delete hapus, Ctrl atau Cmd+Z urungkan.`}
      className={cn('flex w-full overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', className)}
    >
      <DrawingToolbar {...tools.toolbar} />
      <div className="relative flex min-w-0 flex-1 flex-col">
        <div
          ref={containerRef}
          className="min-h-[200px] w-full flex-1"
          aria-label={`${symbol} ${interval} candlestick chart`}
          role="img"
          style={{ cursor: tool === 'cursor' ? undefined : 'crosshair' }}
        />
        {lowerGroups.map((g, gi) => (
          <div key={g.key} className="relative shrink-0 border-t border-border/60">
            <div
              ref={(el) => {
                lowerRefs.current[gi] = el
              }}
              role="img"
              aria-label={`Panel bawah: ${g.lines.map((l) => l.label).join(', ')}`}
              className="h-[110px] w-full sm:h-[130px]"
            />
            <div className="pointer-events-none absolute left-2 top-1.5 flex flex-wrap gap-x-3 text-2xs" aria-hidden="true">
              {legendEntries(g.lines, (i) => lineColor(g.lines[i], i + gi + 1, theme.up, theme.down)).map((e) => (
                <span key={e.label} className="inline-flex items-center gap-1.5 rounded-md bg-background/70 px-1.5 py-0.5 text-muted-foreground">
                  <span className="h-0.5 w-3 rounded" style={{ backgroundColor: e.color }} />
                  {e.label}
                </span>
              ))}
            </div>
          </div>
        ))}
        {(legend.length > 0 || indicatorNote) && (
          <div className="pointer-events-none absolute left-2 top-2 flex max-w-[80%] flex-wrap gap-x-3 gap-y-1 text-2xs">
            {legend.map((e) => (
              <span key={e.label} className="inline-flex items-center gap-1.5 rounded-md bg-background/70 px-1.5 py-0.5 text-muted-foreground">
                <span className="h-0.5 w-3 rounded" style={{ backgroundColor: e.color }} aria-hidden="true" />
                {e.label}
              </span>
            ))}
            {indicatorNote && (
              <span className="inline-flex items-center rounded-md bg-background/80 px-1.5 py-0.5 text-muted-foreground">{indicatorNote}</span>
            )}
          </div>
        )}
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
