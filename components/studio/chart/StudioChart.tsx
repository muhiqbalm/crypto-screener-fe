'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  createChart,
  ColorType,
  CrosshairMode,
  type IChartApi,
  type ISeriesApi,
  type LogicalRange,
  type MouseEventParams,
  type SeriesMarker,
  type Time,
} from 'lightweight-charts'
import { useTheme } from 'next-themes'
import { getChartTheme } from '@/lib/chart-theme'
import { axisPrice, chartTickLabel, chartTimeLabel, toChartTime } from '@/lib/chart/candles'
import type { StudioLine, StudioMarker, StudioRunResponse, StudioTrade } from '@/lib/api/types/studio'
import { isHistogramLine, legendEntries, linePoints, lineRuns, splitOverlays, tradeLevels } from '@/lib/studio/overlays'
import { anchorToPixel, hitTestDrawings, moveDrawing, pixelToAnchor, timeToLogical, type Pt } from '@/lib/studio/drawings/anchor'
import { newDrawingId, POINTS_NEEDED, TOOL_LABEL, type Anchor, type Drawing, type DrawingTool } from '@/lib/studio/drawings/model'
import { BoxesPrimitive, DrawingsPrimitive, withAlpha } from './primitives'
import { DrawingToolbar } from './DrawingToolbar'
import { useDrawings } from './useDrawings'

/**
 * Overlay line colours (same family as the Lab equity palette, readable on both
 * themes). Amber first: sky blue is the default drawing colour.
 */
export const LINE_COLORS = ['#f59e0b', '#a78bfa', '#2dd4bf', '#f472b6', '#facc15', '#38bdf8']

/** Monospace on the canvas (CSS variables do not resolve there), so axis widths line up between panes. */
const CHART_FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
const FIGURE_SPACE = '\u2007'

export interface ChartFocus {
  t: number
  /** Changes on every click so the same trade can be focused twice. */
  nonce: number
  /** Picked trade: its entry / SL / TP levels are highlighted. */
  trade?: StudioTrade
}

/** Supertrend "naik" / "turun" (and other up/down pairs) take the candle colours; the rest the palette. */
export function lineColor(line: StudioLine, index: number, up: string, down: string): string {
  if (/\b(naik|bullish|up)\b/i.test(line.label)) return up
  if (/\b(turun|bearish|down)\b/i.test(line.label)) return down
  return LINE_COLORS[index % LINE_COLORS.length]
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

function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
}

type Drag = { id: string; start: Pt; original: Drawing; handle: number | null; pointerId: number }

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
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const drawPrimRef = useRef<DrawingsPrimitive | null>(null)

  const times = useMemo(() => result.candles.map((c) => c.t), [result])
  const { priceLines, segments, lowerGroups } = useMemo(() => splitOverlays(result.overlays.lines), [result])
  const theme = getChartTheme(isDark)
  const priceColor = (i: number) => lineColor(priceLines[i], i, theme.up, theme.down)
  const lowerColor = (g: number, i: number) => lineColor(lowerGroups[g].lines[i], i + g + 1, theme.up, theme.down)

  const d = useDrawings(storageKey)
  // Tool and placed points are mirrored in refs: chart events come from outside
  // React, so two quick clicks can arrive before the re-render with fresh state.
  const [tool, setToolState] = useState<DrawingTool>('cursor')
  const [pending, setPendingState] = useState<Anchor[]>([])
  const toolRef = useRef<DrawingTool>('cursor')
  const pendingRef = useRef<Anchor[]>([])
  const setTool = (t: DrawingTool) => {
    toolRef.current = t
    setToolState(t)
  }
  const setPending = (p: Anchor[]) => {
    pendingRef.current = p
    setPendingState(p)
  }
  const [hover, setHover] = useState<Anchor | null>(null)
  const [dragPreview, setDragPreviewState] = useState<Drawing | null>(null)
  const dragPreviewRef = useRef<Drawing | null>(null)
  const setDragPreview = (v: Drawing | null) => {
    dragPreviewRef.current = v
    setDragPreviewState(v)
  }
  const dragRef = useRef<Drag | null>(null)
  const pressRef = useRef<Pt | null>(null)

  // Drawing in progress (placed points + the hovered point as preview).
  const preview: Drawing | null = useMemo(() => {
    if (tool === 'cursor' || (pending.length === 0 && !hover)) return null
    const pts = [...pending, ...(hover ? [hover] : [])].slice(0, POINTS_NEEDED[tool])
    if (pts.length === 0) return null
    while (pts.length < POINTS_NEEDED[tool]) pts.push(pts[pts.length - 1])
    return { id: '__preview', type: tool, points: pts, color: d.color }
  }, [tool, pending, hover, d.color])

  const shown = useMemo(
    () => (dragPreview ? d.drawings.map((x) => (x.id === dragPreview.id ? dragPreview : x)) : d.drawings),
    [d.drawings, dragPreview],
  )

  // ── Event handlers (read by the chart subscriptions through a ref) ─────
  const handlers = {
    /** Places one point of the active tool at a pane pixel (a click that did not pan). */
    place(point: Pt) {
      const c = drawPrimRef.current?.coords()
      const tool = toolRef.current
      if (tool === 'cursor' || !c) return
      const a = pixelToAnchor(c, times, point.x, point.y)
      if (!a) return
      const pts = [...pendingRef.current, a]
      if (pts.length >= POINTS_NEEDED[tool]) {
        const nd: Drawing = { id: newDrawingId(), type: tool, points: pts, color: d.color }
        d.add(nd)
        d.setSelectedId(nd.id)
        setPending([])
        setHover(null)
        setTool('cursor')
      } else {
        setPending(pts)
      }
    },
    move(param: MouseEventParams<Time>) {
      if (toolRef.current === 'cursor') return
      const c = drawPrimRef.current?.coords()
      if (!param.point || !c) {
        setHover(null)
        return
      }
      setHover(pixelToAnchor(c, times, param.point.x, param.point.y))
    },
    pointerDown(e: PointerEvent) {
      if (e.button !== 0) return
      const c = drawPrimRef.current?.coords()
      const el = mainRef.current
      if (!c || !el) return
      const r = el.getBoundingClientRect()
      const p = { x: e.clientX - r.left, y: e.clientY - r.top }
      if (toolRef.current !== 'cursor') {
        // Placement uses our own click detection: the chart's own click event
        // swallows a quick second click as a double click.
        pressRef.current = p
        return
      }
      const hit = hitTestDrawings(d.drawings, (a) => anchorToPixel(c, times, a), p, d.selectedId)
      if (!hit) {
        if (d.selectedId) d.setSelectedId(null)
        return
      }
      const original = d.drawings.find((x) => x.id === hit.id)
      if (!original) return
      d.setSelectedId(hit.id)
      // Take the gesture away from the chart (no pan while dragging a drawing);
      // keep keyboard focus here so Delete / Ctrl+Z work right after.
      e.preventDefault()
      wrapRef.current?.focus({ preventScroll: true })
      chartRef.current?.applyOptions({ handleScroll: false, handleScale: false })
      el.setPointerCapture?.(e.pointerId)
      dragRef.current = { id: hit.id, start: p, original, handle: hit.part === 'handle' ? hit.index : null, pointerId: e.pointerId }
    },
    pointerMove(e: PointerEvent) {
      const drag = dragRef.current
      const c = drawPrimRef.current?.coords()
      const el = mainRef.current
      if (!drag || !c || !el) return
      const r = el.getBoundingClientRect()
      const p = { x: e.clientX - r.left, y: e.clientY - r.top }
      if (drag.handle === null) {
        setDragPreview(moveDrawing(c, times, drag.original, p.x - drag.start.x, p.y - drag.start.y))
      } else {
        const a = pixelToAnchor(c, times, p.x, p.y)
        if (!a) return
        const points = drag.original.points.map((q, i) => (i === drag.handle ? a : q))
        setDragPreview({ ...drag.original, points })
      }
    },
    pointerUp(e: PointerEvent) {
      const press = pressRef.current
      pressRef.current = null
      if (press && toolRef.current !== 'cursor' && mainRef.current) {
        const r = mainRef.current.getBoundingClientRect()
        const p = { x: e.clientX - r.left, y: e.clientY - r.top }
        // Moved more than a few px = the user panned the chart, not a click.
        if (Math.hypot(p.x - press.x, p.y - press.y) <= 4) handlers.place(p)
        return
      }
      const drag = dragRef.current
      if (!drag) return
      dragRef.current = null
      chartRef.current?.applyOptions({ handleScroll: true, handleScale: true })
      const moved = dragPreviewRef.current
      if (moved && JSON.stringify(moved.points) !== JSON.stringify(drag.original.points)) d.replace(moved)
      setDragPreview(null)
    },
  }
  const handlersRef = useRef(handlers)
  useEffect(() => {
    handlersRef.current = handlers
  })

  // ── Create charts, data, overlays ─────────────────────────────────────
  useEffect(() => {
    const mainEl = mainRef.current
    if (!mainEl || result.candles.length === 0) return
    const theme = getChartTheme(isDark)
    const lowerEls = lowerGroups.map((_, i) => lowerRefs.current[i]).filter((el): el is HTMLDivElement => Boolean(el))
    const colorOf = (l: StudioLine, i: number) => lineColor(l, i, theme.up, theme.down)

    // Same label width on every price axis, so the panes line up bar for bar.
    const lowerValues = lowerGroups.flatMap((g) => g.lines.flatMap((l) => l.points.slice(-300).map((p) => p.v)))
    const labelLen = Math.max(
      ...result.candles.flatMap((c) => [axisPrice(c.h).length, axisPrice(c.l).length]),
      ...lowerValues.filter((v): v is number => typeof v === 'number' && Number.isFinite(v)).map((v) => axisPrice(v).length),
      6,
    )
    const pad = (s: string) => s.padStart(labelLen, FIGURE_SPACE)

    const base = {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: theme.text,
        fontFamily: CHART_FONT,
        fontSize: 12,
      },
      grid: { vertLines: { color: theme.grid }, horzLines: { color: theme.grid } },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: theme.crosshair, labelBackgroundColor: theme.labelBg },
        horzLine: { color: theme.crosshair, labelBackgroundColor: theme.labelBg },
      },
      rightPriceScale: { borderColor: theme.border },
      localization: {
        timeFormatter: (t: Time) => `${chartTimeLabel(Number(t), result.timeframe === '1d')} WIB`,
        priceFormatter: (v: number) => pad(axisPrice(v)),
      },
    }
    // Only the bottom chart shows the time axis.
    const timeScale = (visible: boolean) => ({
      borderColor: theme.border,
      timeVisible: true,
      secondsVisible: false,
      visible,
      tickMarkFormatter: (t: Time, type: number) => chartTickLabel(Number(t), type),
    })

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

    const addLine = (target: IChartApi, l: StudioLine, color: string, lastValueVisible: boolean) => {
      for (const run of lineRuns(l)) {
        const s = target.addLineSeries({ color, lineWidth: 2, priceLineVisible: false, lastValueVisible, crosshairMarkerVisible: false, title: '' })
        s.setData(run as Parameters<typeof s.setData>[0])
      }
    }
    priceLines.forEach((l, i) => addLine(chart, l, colorOf(l, i), false))

    const boxes = new BoxesPrimitive({ bull: theme.up, bear: theme.down, zone: '#38bdf8', text: theme.text })
    series.attachPrimitive(boxes)
    boxes.setData(result.overlays.boxes, segments, times)

    const drawPrim = new DrawingsPrimitive(isDark ? '#18181b' : '#ffffff')
    series.attachPrimitive(drawPrim)
    drawPrim.setTimes(times)

    chartRef.current = chart
    seriesRef.current = series
    boxesRef.current = boxes
    drawPrimRef.current = drawPrim

    const onMove = (p: MouseEventParams<Time>) => handlersRef.current.move(p)
    chart.subscribeCrosshairMove(onMove)
    const onDown = (e: PointerEvent) => handlersRef.current.pointerDown(e)
    const onPMove = (e: PointerEvent) => handlersRef.current.pointerMove(e)
    const onUp = (e: PointerEvent) => handlersRef.current.pointerUp(e)
    mainEl.addEventListener('pointerdown', onDown, true)
    mainEl.addEventListener('pointermove', onPMove)
    mainEl.addEventListener('pointerup', onUp)
    mainEl.addEventListener('pointercancel', onUp)

    // Lower panes: one chart per indicator group, same bars (whitespace series), synced logical range.
    const lowers: IChartApi[] = lowerEls.map((el, g) => {
      const lc = createChart(el, { ...base, timeScale: timeScale(g === lowerEls.length - 1) })
      const ws = lc.addLineSeries({ visible: false, priceLineVisible: false, lastValueVisible: false })
      ws.setData(result.candles.map((c) => ({ time: toChartTime(c.t) as Time })))
      lowerGroups[g].lines.forEach((l, i) => {
        if (isHistogramLine(l)) {
          // MACD histogram: bars coloured by sign instead of a line.
          const h = lc.addHistogramSeries({ priceLineVisible: false, lastValueVisible: false, base: 0 })
          h.setData(
            linePoints(l).map((p) =>
              p.value === undefined
                ? { time: p.time as Time }
                : { time: p.time as Time, value: p.value, color: withAlpha(p.value >= 0 ? theme.up : theme.down, 0.55) },
            ),
          )
          return
        }
        addLine(lc, l, colorOf(l, i + g + 1), true)
      })
      return lc
    })
    const all = [chart, ...lowers]
    const unsync: (() => void)[] = []
    if (lowers.length > 0) {
      let syncing = false
      for (const from of all) {
        const h = (r: LogicalRange | null) => {
          if (!r || syncing) return
          syncing = true
          for (const to of all) if (to !== from) to.timeScale().setVisibleLogicalRange(r)
          syncing = false
        }
        from.timeScale().subscribeVisibleLogicalRangeChange(h)
        unsync.push(() => from.timeScale().unsubscribeVisibleLogicalRangeChange(h))
      }
    }

    // Show the last ~150 bars, like a trading chart (the rest is a scroll away).
    const n = result.candles.length
    chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - 150), to: n + 3 })

    return () => {
      unsync.forEach((f) => f())
      mainEl.removeEventListener('pointerdown', onDown, true)
      mainEl.removeEventListener('pointermove', onPMove)
      mainEl.removeEventListener('pointerup', onUp)
      mainEl.removeEventListener('pointercancel', onUp)
      chart.unsubscribeCrosshairMove(onMove)
      lowers.forEach((lc) => lc.remove())
      chart.remove()
      chartRef.current = null
      seriesRef.current = null
      boxesRef.current = null
      drawPrimRef.current = null
    }
  }, [result, isDark, times, priceLines, segments, lowerGroups])

  // Entry / SL / TP of the picked trade (re-applied after the chart is recreated).
  useEffect(() => {
    const t = getChartTheme(isDark)
    boxesRef.current?.setHighlight(focus?.trade ? tradeLevels(focus.trade, { up: t.up, down: t.down, muted: t.text }) : [])
  }, [focus, result, isDark])

  // Push drawings to the primitive (also after the chart was recreated).
  useEffect(() => {
    drawPrimRef.current?.setState(shown, d.selectedId, preview)
  }, [shown, d.selectedId, preview, result, isDark])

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

  const pickTool = (t: DrawingTool) => {
    setTool(t)
    setPending([])
    setHover(null)
    if (t !== 'cursor') d.setSelectedId(null)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (isTypingTarget(e.target)) return
    if (e.key === 'Escape') {
      if (tool !== 'cursor' || pending.length > 0) pickTool('cursor')
      else d.setSelectedId(null)
      e.preventDefault()
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && d.selectedId) {
      d.remove(d.selectedId)
      d.setSelectedId(null)
      e.preventDefault()
    } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
      d.undo()
      e.preventDefault()
    }
  }

  const onColor = (c: string) => {
    d.setColor(c)
    const sel = d.drawings.find((x) => x.id === d.selectedId)
    if (sel && sel.color !== c) d.replace({ ...sel, color: c })
  }

  const status =
    tool === 'cursor'
      ? d.selectedId
        ? 'Gambar terpilih: geser untuk memindah, tarik titiknya untuk mengubah, Delete untuk menghapus.'
        : null
      : `${TOOL_LABEL[tool]}: klik ${POINTS_NEEDED[tool] === 1 ? 'satu titik' : `${POINTS_NEEDED[tool]} titik`} di chart. Esc untuk batal.`

  return (
    <div
      ref={wrapRef}
      role="group"
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerDown={() => wrapRef.current?.focus({ preventScroll: true })}
      aria-label={`Chart ${result.symbol} ${result.timeframe}. Alat gambar di kiri; Esc batal, Delete hapus, Ctrl atau Cmd+Z urungkan.`}
      className="flex overflow-hidden rounded-2xl border border-border bg-background/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <DrawingToolbar
        tool={tool}
        onTool={pickTool}
        color={d.color}
        onColor={onColor}
        canUndo={d.canUndo}
        onUndo={d.undo}
        hasSelection={Boolean(d.selectedId)}
        onDeleteSelected={() => {
          if (d.selectedId) d.remove(d.selectedId)
          d.setSelectedId(null)
        }}
        count={d.drawings.length}
        onClearAll={() => {
          d.clear()
          d.setSelectedId(null)
        }}
      />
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
