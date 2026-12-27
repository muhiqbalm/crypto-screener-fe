/**
 * lightweight-charts 4.2 series primitives for the Studio chart:
 *   - BoxesPrimitive: OB / FVG / zone rectangles from the run overlays, the
 *     structure levels (BOS / CHoCH / sweeps) and the picked trade's
 *     entry / SL / TP levels;
 *   - DrawingsPrimitive: the user's drawings (trend line, ray, horizontal
 *     line/ray, rectangle, Fibonacci), the drawing being placed, selection
 *     handles, and price labels on the right axis for horizontal lines.
 * Pixels are recomputed in updateAllViews (called on every viewport change)
 * from (time, price) anchors via ../../lib/studio/drawings/anchor.ts.
 */
import type {
  ISeriesPrimitive,
  ISeriesPrimitiveAxisView,
  ISeriesPrimitivePaneRenderer,
  ISeriesPrimitivePaneView,
  SeriesAttachedParameter,
  Time,
} from 'lightweight-charts'
import type { StudioBox, StudioBoxKind } from '@/lib/api/types/studio'
import type { Segment } from '@/lib/studio/overlays'
import { anchorToPixel, extendRay, fibPrice, HANDLE_RADIUS, timeToLogical, type ChartCoords, type Pt } from '@/lib/chart/drawings/anchor'
import { FIB_LEVELS, type Anchor, type Drawing, type DrawingType } from '@/lib/chart/drawings/model'
import { axisPrice } from '@/lib/chart/candles'

type Target = Parameters<ISeriesPrimitivePaneRenderer['draw']>[0]
type Attached = SeriesAttachedParameter<Time>

/** "#38bdf8" + alpha → "rgba(56,189,248,0.2)". */
export function withAlpha(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return hex
  const n = parseInt(m[1], 16)
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`
}

/** ChartCoords from an attached primitive (time scale + its series). */
export function coordsOf(p: Attached): ChartCoords {
  const ts = p.chart.timeScale()
  return {
    coordinateToLogical: (x) => ts.coordinateToLogical(x),
    logicalToCoordinate: (l) => ts.logicalToCoordinate(l as Parameters<typeof ts.logicalToCoordinate>[0]),
    coordinateToPrice: (y) => p.series.coordinateToPrice(y),
    priceToCoordinate: (price) => p.series.priceToCoordinate(price),
  }
}

// ── Boxes ─────────────────────────────────────────────────────────────────

export interface BoxPalette {
  bull: string
  bear: string
  zone: string
  text: string
}

function boxColor(kind: StudioBoxKind, pal: BoxPalette): string {
  if (kind === 'ob_bull' || kind === 'fvg_bull') return pal.bull
  if (kind === 'ob_bear' || kind === 'fvg_bear') return pal.bear
  return pal.zone
}

interface BoxRect {
  x1: number
  x2: number
  y1: number
  y2: number
  color: string
  fvg: boolean
  label: string
}

interface SegLine {
  x1: number
  x2: number
  y: number
  color: string
  dashed: boolean
  label: string
  bold: boolean
}

export class BoxesPrimitive implements ISeriesPrimitive<Time> {
  private _p: Attached | null = null
  private _boxes: StudioBox[] = []
  private _segments: Segment[] = []
  private _highlight: Segment[] = []
  private _times: number[] = []
  private _rects: BoxRect[] = []
  private _segLines: SegLine[] = []
  private readonly _views: ISeriesPrimitivePaneView[]

  constructor(private readonly _pal: BoxPalette) {
    const renderer: ISeriesPrimitivePaneRenderer = {
      draw: () => {},
      drawBackground: (target: Target) => this._draw(target),
    }
    this._views = [{ zOrder: () => 'bottom', renderer: () => renderer }]
  }

  attached(p: Attached) {
    this._p = p
  }

  detached() {
    this._p = null
  }

  setData(boxes: StudioBox[], segments: Segment[], times: number[]) {
    this._boxes = boxes
    this._segments = segments
    this._times = times
    this.updateAllViews()
    this._p?.requestUpdate()
  }

  /** Live candles extend the bar list (boxes still active stretch to the newest bar). */
  setTimes(times: number[]) {
    this._times = times
    this.updateAllViews()
    this._p?.requestUpdate()
  }

  /** Levels of the trade picked in the trade list (drawn bold, on top of the rest). */
  setHighlight(segments: Segment[]) {
    this._highlight = segments
    this.updateAllViews()
    this._p?.requestUpdate()
  }

  paneViews() {
    return this._views
  }

  updateAllViews() {
    const p = this._p
    if (!p || this._times.length === 0) {
      this._rects = []
      this._segLines = []
      return
    }
    const c = coordsOf(p)
    const half = (p.chart.timeScale().options().barSpacing ?? 6) / 2
    const last = this._times.length - 1
    const segs: SegLine[] = []
    const addSeg = (sg: Segment, bold: boolean) => {
      const l1 = timeToLogical(this._times, sg.t1)
      const l2 = timeToLogical(this._times, sg.t2)
      if (l1 === null || l2 === null) return
      const x1 = c.logicalToCoordinate(l1)
      const x2 = c.logicalToCoordinate(l2)
      const y = c.priceToCoordinate(sg.price)
      if (x1 === null || x2 === null || y === null) return
      segs.push({ x1: Math.min(x1, x2), x2: Math.max(x1, x2), y, color: sg.color, dashed: Boolean(sg.dashed), label: sg.label, bold })
    }
    for (const sg of this._segments) addSeg(sg, false)
    for (const sg of this._highlight) addSeg(sg, true)
    this._segLines = segs
    const out: BoxRect[] = []
    for (const b of this._boxes) {
      const l1 = timeToLogical(this._times, b.t1)
      const l2 = b.t2 === null ? last : timeToLogical(this._times, b.t2)
      if (l1 === null || l2 === null) continue
      const x1 = c.logicalToCoordinate(l1)
      const x2 = c.logicalToCoordinate(l2)
      const y1 = c.priceToCoordinate(b.top)
      const y2 = c.priceToCoordinate(b.bottom)
      if (x1 === null || x2 === null || y1 === null || y2 === null) continue
      out.push({
        x1: Math.min(x1, x2) - half,
        x2: Math.max(x1, x2) + half,
        y1: Math.min(y1, y2),
        y2: Math.max(y1, y2),
        color: boxColor(b.kind, this._pal),
        fvg: b.kind === 'fvg_bull' || b.kind === 'fvg_bear',
        label: b.label,
      })
    }
    this._rects = out
  }

  private _draw(target: Target) {
    target.useMediaCoordinateSpace(({ context: ctx }) => {
      ctx.save()
      ctx.font = '11px ui-monospace, monospace'
      for (const r of this._rects) {
        const w = r.x2 - r.x1
        const h = Math.max(1, r.y2 - r.y1)
        ctx.fillStyle = withAlpha(r.color, r.fvg ? 0.12 : 0.18)
        ctx.fillRect(r.x1, r.y1, w, h)
        ctx.strokeStyle = withAlpha(r.color, 0.55)
        ctx.lineWidth = 1
        ctx.setLineDash(r.fvg ? [4, 3] : [])
        ctx.strokeRect(r.x1 + 0.5, r.y1 + 0.5, w, h)
        if (w > 60 && h > 12) {
          ctx.fillStyle = withAlpha(r.color, 0.9)
          ctx.fillText(r.label, r.x1 + 4, r.y1 + 11)
        }
      }
      for (const sg of this._segLines) {
        ctx.strokeStyle = sg.color
        ctx.lineWidth = sg.bold ? 2 : 1
        ctx.setLineDash(sg.dashed ? [4, 3] : [])
        ctx.beginPath()
        ctx.moveTo(sg.x1, Math.round(sg.y) + 0.5)
        ctx.lineTo(sg.x2, Math.round(sg.y) + 0.5)
        ctx.stroke()
        if (sg.x2 - sg.x1 > 24 || sg.bold) {
          ctx.fillStyle = sg.color
          ctx.font = sg.bold ? 'bold 11px ui-monospace, monospace' : '10px ui-monospace, monospace'
          ctx.fillText(sg.label, sg.bold ? sg.x2 + 4 : sg.x1 + 2, sg.y - 3)
        }
      }
      ctx.restore()
    })
  }
}

// ── Drawings ──────────────────────────────────────────────────────────────

interface DrawnShape {
  d: Drawing
  px: Pt[]
  /** Fibonacci: y per level. */
  fib?: { level: number; y: number; price: number }[]
  selected: boolean
  preview: boolean
}

class PriceLabel implements ISeriesPrimitiveAxisView {
  constructor(
    private readonly _y: number,
    private readonly _text: string,
    private readonly _color: string,
  ) {}
  coordinate() {
    return this._y
  }
  text() {
    return this._text
  }
  textColor() {
    return '#0b0b0f'
  }
  backColor() {
    return this._color
  }
}

const HORIZONTAL: DrawingType[] = ['hline', 'hray']

export class DrawingsPrimitive implements ISeriesPrimitive<Time> {
  private _p: Attached | null = null
  private _times: number[] = []
  private _drawings: Drawing[] = []
  private _preview: Drawing | null = null
  private _selected: string | null = null
  private _shapes: DrawnShape[] = []
  private _axis: ISeriesPrimitiveAxisView[] = []
  private readonly _views: ISeriesPrimitivePaneView[]

  constructor(private readonly _handleFill: string) {
    const renderer: ISeriesPrimitivePaneRenderer = { draw: (target: Target) => this._draw(target) }
    this._views = [{ zOrder: () => 'top', renderer: () => renderer }]
  }

  attached(p: Attached) {
    this._p = p
  }

  detached() {
    this._p = null
  }

  /** The chart API slice used for pixel ⇄ anchor (null before attach). */
  coords(): ChartCoords | null {
    return this._p ? coordsOf(this._p) : null
  }

  setTimes(times: number[]) {
    this._times = times
    this._refresh()
  }

  setState(drawings: Drawing[], selected: string | null, preview: Drawing | null) {
    this._drawings = drawings
    this._selected = selected
    this._preview = preview
    this._refresh()
  }

  paneViews() {
    return this._views
  }

  priceAxisViews() {
    return this._axis
  }

  private _refresh() {
    this.updateAllViews()
    this._p?.requestUpdate()
  }

  updateAllViews() {
    const p = this._p
    if (!p || this._times.length === 0) {
      this._shapes = []
      this._axis = []
      return
    }
    const c = coordsOf(p)
    const toPx = (a: Anchor) => anchorToPixel(c, this._times, a)
    const shapes: DrawnShape[] = []
    const axis: ISeriesPrimitiveAxisView[] = []
    const all = this._preview ? [...this._drawings, this._preview] : this._drawings
    for (const d of all) {
      const pts = d.points.map(toPx)
      if (pts.length === 0 || pts.some((q) => q === null)) continue
      const px = pts as Pt[]
      const shape: DrawnShape = { d, px, selected: d.id === this._selected, preview: d === this._preview }
      if (d.type === 'fib' && d.points.length === 2) {
        shape.fib = FIB_LEVELS.map((level) => {
          const price = fibPrice(d.points[0], d.points[1], level)
          return { level, price, y: c.priceToCoordinate(price) ?? NaN }
        }).filter((f) => Number.isFinite(f.y))
      }
      shapes.push(shape)
      if (HORIZONTAL.includes(d.type)) axis.push(new PriceLabel(px[0].y, axisPrice(d.points[0].p), d.color))
    }
    this._shapes = shapes
    this._axis = axis
  }

  private _draw(target: Target) {
    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const width = mediaSize.width
      ctx.save()
      ctx.lineCap = 'round'
      ctx.font = '11px ui-monospace, monospace'
      for (const s of this._shapes) {
        const { d, px } = s
        ctx.strokeStyle = d.color
        ctx.fillStyle = d.color
        ctx.lineWidth = s.selected ? 2.5 : 1.75
        ctx.setLineDash(s.preview ? [5, 4] : [])
        const line = (a: Pt, b: Pt) => {
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
          ctx.stroke()
        }
        switch (d.type) {
          case 'trend':
            if (px.length === 2) line(px[0], px[1])
            break
          case 'ray':
            if (px.length === 2) line(px[0], extendRay(px[0], px[1], width))
            break
          case 'hline':
            line({ x: 0, y: px[0].y }, { x: width, y: px[0].y })
            break
          case 'hray':
            line(px[0], { x: width, y: px[0].y })
            break
          case 'rect':
            if (px.length === 2) {
              const x = Math.min(px[0].x, px[1].x)
              const y = Math.min(px[0].y, px[1].y)
              const w = Math.abs(px[1].x - px[0].x)
              const h = Math.abs(px[1].y - px[0].y)
              ctx.fillStyle = withAlpha(d.color, 0.14)
              ctx.fillRect(x, y, w, h)
              ctx.strokeRect(x, y, w, h)
            }
            break
          case 'fib':
            if (px.length === 2 && s.fib) {
              const x1 = Math.min(px[0].x, px[1].x)
              const x2 = Math.max(px[0].x, px[1].x)
              ctx.lineWidth = s.selected ? 1.75 : 1.25
              for (const f of s.fib) {
                line({ x: x1, y: f.y }, { x: x2, y: f.y })
                ctx.fillStyle = d.color
                ctx.fillText(`${f.level} (${axisPrice(f.price)})`, x1 + 4, f.y - 3)
              }
              ctx.setLineDash([3, 3])
              ctx.lineWidth = 1
              line(px[0], px[1])
            }
            break
        }
        if (s.selected || s.preview) {
          ctx.setLineDash([])
          ctx.lineWidth = 2
          for (const q of px) {
            ctx.beginPath()
            ctx.arc(q.x, q.y, HANDLE_RADIUS, 0, Math.PI * 2)
            ctx.fillStyle = this._handleFill
            ctx.fill()
            ctx.strokeStyle = d.color
            ctx.stroke()
          }
        }
      }
      ctx.restore()
    })
  }
}
