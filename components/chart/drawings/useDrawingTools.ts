'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { IChartApi, MouseEventParams, Time } from 'lightweight-charts'
import { anchorToPixel, hitTestDrawings, moveDrawing, pixelToAnchor, type Pt } from '@/lib/chart/drawings/anchor'
import { newDrawingId, POINTS_NEEDED, TOOL_LABEL, type Anchor, type Drawing, type DrawingTool } from '@/lib/chart/drawings/model'
import type { DrawingsPrimitive } from '../primitives'
import { useDrawings } from './useDrawings'
import type { DrawingToolbarProps } from './DrawingToolbar'

function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
}

type Drag = { id: string; start: Pt; original: Drawing; handle: number | null }

/**
 * TradingView-style drawing interaction for one lightweight-charts chart, shared
 * by Pasar → Chart and the Studio chart (one implementation):
 *
 *   - click-click placement snapped to candle times (our own click detection:
 *     the chart swallows a quick second click as a double click);
 *   - select, drag to move, drag a handle to reshape;
 *   - Esc, Delete / Backspace, Ctrl / Cmd+Z on the focusable wrapper;
 *   - persisted per user + symbol + timeframe (useDrawings).
 *
 * The chart component creates the chart, the candle series and a
 * DrawingsPrimitive, then calls `attach(chart, primitive, paneElement)` (and the
 * returned cleanup on teardown). `getTimes` returns the candle open times (UTC
 * seconds) the anchors snap to; it may grow while live candles arrive.
 */
export function useDrawingTools({
  storageKey,
  getTimes,
  wrapRef,
}: {
  storageKey: string
  getTimes: () => readonly number[]
  wrapRef: React.RefObject<HTMLElement | null>
}) {
  const d = useDrawings(storageKey)
  const chartRef = useRef<IChartApi | null>(null)
  const primRef = useRef<DrawingsPrimitive | null>(null)
  const paneRef = useRef<HTMLElement | null>(null)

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

  const localPoint = (e: PointerEvent): Pt | null => {
    const el = paneRef.current
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  // ── Event handlers (read by the chart subscriptions through a ref) ─────
  const handlers = {
    /** Places one point of the active tool at a pane pixel (a click that did not pan). */
    place(point: Pt) {
      const c = primRef.current?.coords()
      const t = toolRef.current
      if (t === 'cursor' || !c) return
      const a = pixelToAnchor(c, getTimes(), point.x, point.y)
      if (!a) return
      const pts = [...pendingRef.current, a]
      if (pts.length >= POINTS_NEEDED[t]) {
        const nd: Drawing = { id: newDrawingId(), type: t, points: pts, color: d.color }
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
      const c = primRef.current?.coords()
      if (!param.point || !c) {
        setHover(null)
        return
      }
      setHover(pixelToAnchor(c, getTimes(), param.point.x, param.point.y))
    },
    pointerDown(e: PointerEvent) {
      if (e.button !== 0) return
      const c = primRef.current?.coords()
      const p = localPoint(e)
      if (!c || !p) return
      if (toolRef.current !== 'cursor') {
        pressRef.current = p
        return
      }
      const times = getTimes()
      const hit = hitTestDrawings(d.drawings, (a) => anchorToPixel(c, times, a), p, d.selectedId)
      if (!hit) {
        if (d.selectedId) d.setSelectedId(null)
        return
      }
      const original = d.drawings.find((x) => x.id === hit.id)
      if (!original) return
      d.setSelectedId(hit.id)
      // Take the gesture away from the chart (no pan while dragging a drawing);
      // keep keyboard focus on the wrapper so Delete / Ctrl+Z work right after.
      e.preventDefault()
      wrapRef.current?.focus({ preventScroll: true })
      chartRef.current?.applyOptions({ handleScroll: false, handleScale: false })
      paneRef.current?.setPointerCapture?.(e.pointerId)
      dragRef.current = { id: hit.id, start: p, original, handle: hit.part === 'handle' ? hit.index : null }
    },
    pointerMove(e: PointerEvent) {
      const drag = dragRef.current
      const c = primRef.current?.coords()
      const p = localPoint(e)
      if (!drag || !c || !p) return
      const times = getTimes()
      if (drag.handle === null) {
        setDragPreview(moveDrawing(c, times, drag.original, p.x - drag.start.x, p.y - drag.start.y))
      } else {
        const a = pixelToAnchor(c, times, p.x, p.y)
        if (!a) return
        setDragPreview({ ...drag.original, points: drag.original.points.map((q, i) => (i === drag.handle ? a : q)) })
      }
    },
    pointerUp(e: PointerEvent) {
      const press = pressRef.current
      pressRef.current = null
      if (press && toolRef.current !== 'cursor') {
        const p = localPoint(e)
        // Moved more than a few px = the user panned the chart, not a click.
        if (p && Math.hypot(p.x - press.x, p.y - press.y) <= 4) handlers.place(p)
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
  const viewRef = useRef({ shown, selectedId: d.selectedId, preview })
  useEffect(() => {
    handlersRef.current = handlers
    viewRef.current = { shown, selectedId: d.selectedId, preview }
  })

  // Push drawings to the primitive on every change.
  useEffect(() => {
    primRef.current?.setState(shown, d.selectedId, preview)
  }, [shown, d.selectedId, preview])

  /** Wire a freshly created chart; returns the cleanup for its teardown. */
  const attach = useCallback((chart: IChartApi, prim: DrawingsPrimitive, pane: HTMLElement) => {
    chartRef.current = chart
    primRef.current = prim
    paneRef.current = pane
    const v = viewRef.current
    prim.setState(v.shown, v.selectedId, v.preview)

    const onMove = (p: MouseEventParams<Time>) => handlersRef.current.move(p)
    const onDown = (e: PointerEvent) => handlersRef.current.pointerDown(e)
    const onPMove = (e: PointerEvent) => handlersRef.current.pointerMove(e)
    const onUp = (e: PointerEvent) => handlersRef.current.pointerUp(e)
    chart.subscribeCrosshairMove(onMove)
    pane.addEventListener('pointerdown', onDown, true)
    pane.addEventListener('pointermove', onPMove)
    pane.addEventListener('pointerup', onUp)
    pane.addEventListener('pointercancel', onUp)
    return () => {
      pane.removeEventListener('pointerdown', onDown, true)
      pane.removeEventListener('pointermove', onPMove)
      pane.removeEventListener('pointerup', onUp)
      pane.removeEventListener('pointercancel', onUp)
      chart.unsubscribeCrosshairMove(onMove)
      if (chartRef.current === chart) {
        chartRef.current = null
        primRef.current = null
        paneRef.current = null
      }
    }
  }, [])

  const pickTool = (t: DrawingTool) => {
    setTool(t)
    setPending([])
    setHover(null)
    if (t !== 'cursor') d.setSelectedId(null)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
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

  const toolbar: DrawingToolbarProps = {
    tool,
    onTool: pickTool,
    color: d.color,
    onColor,
    canUndo: d.canUndo,
    onUndo: d.undo,
    hasSelection: Boolean(d.selectedId),
    onDeleteSelected: () => {
      if (d.selectedId) d.remove(d.selectedId)
      d.setSelectedId(null)
    },
    count: d.drawings.length,
    onClearAll: () => {
      d.clear()
      d.setSelectedId(null)
    },
  }

  return { attach, toolbar, onKeyDown, status, tool, count: d.drawings.length }
}
