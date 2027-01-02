/**
 * Run overlays → what the Studio chart draws (pure).
 *
 *   - price-pane lines → line series (null points = gaps);
 *   - 2-point horizontal price lines (BOS / CHoCH / sweeps) → segments drawn
 *     by a primitive (up to 40 per block; as series they would flood the legend);
 *   - lower-pane lines → one pane per `group` (each group has its own scale).
 */
import type { StudioBox, StudioLine, StudioMarker, StudioTrade } from '@/lib/api/types/studio'
import type { OverlayMarker } from '@/lib/lab/overlay'
import { getChartTheme, type ChartTheme } from '@/lib/chart-theme'
import { toChartTime } from '@/lib/chart/candles'
import { timeToLogical } from '@/lib/chart/drawings/anchor'

export interface ChartPoint {
  time: number
  value?: number
}

export interface Segment {
  id: string
  label: string
  t1: number
  t2: number
  price: number
  color: string
  dashed?: boolean
}

export interface LowerGroup {
  key: string
  lines: StudioLine[]
}

/**
 * Sorted points in chart time (WIB shift). A null / non-finite value becomes
 * whitespace (`{time}` without value), which breaks the line there.
 * Duplicate times keep the last value.
 */
export function linePoints(line: StudioLine): ChartPoint[] {
  const out: ChartPoint[] = []
  for (const p of [...line.points].filter((x) => Number.isFinite(x.t)).sort((a, b) => a.t - b.t)) {
    const time = toChartTime(p.t)
    const pt: ChartPoint = typeof p.v === 'number' && Number.isFinite(p.v) ? { time, value: p.v } : { time }
    if (out.length > 0 && out[out.length - 1].time === time) out[out.length - 1] = pt
    else out.push(pt)
  }
  return out
}

/** A structure level: price pane, exactly two valued points at the same price. */
export function isSegmentLine(line: StudioLine): boolean {
  if (line.pane === 'lower') return false
  const pts = line.points.filter((p) => typeof p.v === 'number' && Number.isFinite(p.v))
  return pts.length === 2 && line.points.length === 2 && pts[0].v === pts[1].v
}

/** Structure levels: BOS grey, CHOCH violet, sweep amber (dashed), anything else blue. */
function segmentColor(label: string, theme: ChartTheme): { color: string; dashed: boolean } {
  const [amber, violet, , blue] = theme.lines
  const l = label.toLowerCase()
  if (l.includes('choch')) return { color: violet, dashed: false }
  if (l.includes('bos')) return { color: theme.flat, dashed: false }
  if (l.includes('sweep')) return { color: amber, dashed: true }
  return { color: blue, dashed: false }
}

export function splitOverlays(lines: StudioLine[], theme: ChartTheme = getChartTheme(true)): { priceLines: StudioLine[]; segments: Segment[]; lowerGroups: LowerGroup[] } {
  const priceLines: StudioLine[] = []
  const segments: Segment[] = []
  const groups = new Map<string, StudioLine[]>()
  for (const line of lines) {
    if (line.pane === 'lower') {
      const key = line.group || line.id
      groups.set(key, [...(groups.get(key) ?? []), line])
    } else if (isSegmentLine(line)) {
      const [a, b] = [...line.points].sort((x, y) => x.t - y.t)
      segments.push({ id: line.id, label: line.label, t1: a.t, t2: b.t, price: a.v as number, ...segmentColor(line.label, theme) })
    } else {
      priceLines.push(line)
    }
  }
  return { priceLines, segments, lowerGroups: Array.from(groups, ([key, ls]) => ({ key, lines: ls })) }
}

/** Entry / SL / TP levels of one trade, from entry to exit (highlighted when picked in the trade list). */
export function tradeLevels(t: StudioTrade, colors: { up: string; down: string; muted: string }): Segment[] {
  const out: Segment[] = [
    { id: 'trade:entry', label: 'Entry', t1: t.entry_t, t2: t.exit_t, price: t.entry_price, color: colors.muted, dashed: true },
  ]
  if (typeof t.sl === 'number' && Number.isFinite(t.sl)) out.push({ id: 'trade:sl', label: 'SL', t1: t.entry_t, t2: t.exit_t, price: t.sl, color: colors.down })
  if (typeof t.tp === 'number' && Number.isFinite(t.tp)) out.push({ id: 'trade:tp', label: 'TP', t1: t.entry_t, t2: t.exit_t, price: t.tp, color: colors.up })
  return out
}

/** Legend entries: one per label (Supertrend naik/turun keep their own colour). */
export function legendEntries(lines: StudioLine[], colorOf: (i: number) => string): { label: string; color: string }[] {
  const seen = new Set<string>()
  const out: { label: string; color: string }[] = []
  lines.forEach((l, i) => {
    if (seen.has(l.label)) return
    seen.add(l.label)
    out.push({ label: l.label, color: colorOf(i) })
  })
  return out
}

/** Lower-pane histogram (MACD "Histogram"): drawn as bars coloured by sign. */
export function isHistogramLine(line: StudioLine): boolean {
  return line.pane === 'lower' && /hist/i.test(line.label)
}

/**
 * Contiguous valued stretches of a line. lightweight-charts 4.2 draws a line
 * straight across whitespace, so each stretch becomes its own series to show
 * the gap (Supertrend naik / turun).
 */
export function lineRuns(line: StudioLine): { time: number; value: number }[][] {
  const runs: { time: number; value: number }[][] = []
  let cur: { time: number; value: number }[] = []
  for (const p of linePoints(line)) {
    if (p.value === undefined) {
      if (cur.length > 0) runs.push(cur)
      cur = []
    } else {
      cur.push({ time: p.time, value: p.value })
    }
  }
  if (cur.length > 0) runs.push(cur)
  return runs
}

/** A trade picked in the result list: the chart centres on it and highlights its entry / SL / TP. */
export interface ChartFocus {
  t: number
  /** Changes on every click so the same trade can be focused twice. */
  nonce: number
  trade?: StudioTrade
}

/**
 * Run markers → chart overlay markers, snapped to the chart's candle times
 * (UTC seconds) and sorted. Markers outside the loaded candles are dropped and
 * counted (the chart may show fewer candles than the run used).
 */
export function runMarkers(
  markers: StudioMarker[],
  times: readonly number[],
  colors: { up: string; down: string; muted: string },
): { markers: OverlayMarker[]; dropped: number } {
  const out: OverlayMarker[] = []
  let dropped = 0
  for (const m of markers) {
    const l = timeToLogical(times, m.t)
    const i = l === null ? -1 : Math.round(l)
    if (i < 0 || i >= times.length) {
      dropped++
      continue
    }
    const time = times[i]
    switch (m.kind) {
      case 'entry_long':
        out.push({ time, position: 'belowBar', shape: 'arrowUp', color: colors.up, text: m.text })
        break
      case 'entry_short':
        out.push({ time, position: 'aboveBar', shape: 'arrowDown', color: colors.down, text: m.text })
        break
      case 'exit_tp':
        out.push({ time, position: 'aboveBar', shape: 'circle', color: colors.up, text: m.text })
        break
      case 'exit_sl':
        out.push({ time, position: 'belowBar', shape: 'square', color: colors.down, text: m.text })
        break
      default:
        out.push({ time, position: 'aboveBar', shape: 'circle', color: colors.muted, text: m.text })
    }
  }
  return { markers: out.sort((a, b) => a.time - b.time), dropped }
}

/** Indicator overlays + strategy-run overlays on one chart; null when neither is there. */
export function mergeOverlays(
  ...sources: ({ lines: StudioLine[]; boxes: StudioBox[] } | null | undefined)[]
): { lines: StudioLine[]; boxes: StudioBox[] } | null {
  const present = sources.filter((s): s is { lines: StudioLine[]; boxes: StudioBox[] } => Boolean(s))
  if (present.length === 0) return null
  if (present.length === 1) return present[0]
  return { lines: present.flatMap((s) => s.lines), boxes: present.flatMap((s) => s.boxes) }
}
