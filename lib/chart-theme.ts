import { formatNumber } from '@/lib/utils/format'

/**
 * Shared colours for lightweight-charts (canvas, so CSS tokens can't be used
 * directly). Keep these in sync with the tokens in app/globals.css.
 */
export interface ChartTheme {
  background: string
  text: string
  grid: string
  border: string
  crosshair: string
  /** Solid background for crosshair axis labels. */
  labelBg: string
  up: string
  down: string
  /** Accent for single-series lines (equity, etc) and entry levels. */
  line: string
  /** Draft / "look at this" levels. */
  warn: string
  /** Neutral marks: flat exits, structure levels. */
  flat: string
  /** The card the chart sits on (labels drawn on the canvas need a solid colour). */
  surface: string
  /**
   * Indicator lines, in this order. No green or red: those are the candles. Picked with a
   * palette check on both card colours (adjacent lines stay apart for colour-blind readers,
   * every line >= 3:1 on the card).
   */
  lines: readonly string[]
  fontFamily: string
  /** Axis label size in px. 13 = the app's smallest body text. */
  fontSize: number
  /** Axis and crosshair numbers in app style: `1,234.56`, minus sign "−". */
  priceFormatter: (v: number) => string
  /** Room above and below the series so the top axis label is not clipped. */
  scaleMargins: { top: number; bottom: number }
}

/**
 * Number on a chart's price axis: 16000 → "16,000.00", 335 → "335.00",
 * small coin prices keep enough decimals (0.01234 → "0.0123").
 * Pass as `localization.priceFormatter` (lightweight-charts 4.2).
 */
export function chartPriceFormatter(v: number): string {
  if (!Number.isFinite(v)) return ''
  const abs = Math.abs(v)
  if (abs >= 1 || abs === 0) return formatNumber(v, { digits: 2 })
  return formatNumber(v, { minDigits: 2, maxDigits: abs >= 0.01 ? 4 : 8 })
}

/** Percent axis for curves normalised to 0%: "+12%", "−3.5%". */
export function chartPercentFormatter(digits = 0): (v: number) => string {
  return (v) => (Number.isFinite(v) ? `${formatNumber(v, { digits, signed: true })}%` : '')
}

// amber, violet, magenta, blue, orange, teal
const LINES_DARK = ['#d28e05', '#9887ef', '#e24d8b', '#338ced', '#e76624', '#00a888'] as const
const LINES_LIGHT = ['#bf8400', '#6a4ce2', '#d6498a', '#257de0', '#e0601c', '#00937f'] as const

export function getChartTheme(isDark: boolean): ChartTheme {
  return {
    // Transparent so the chart sits on whatever card surface hosts it.
    background: 'transparent',
    text: isDark ? '#a1b3b2' : '#5a5c69',
    grid: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)',
    border: isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.10)',
    crosshair: isDark ? 'rgba(255,255,255,0.30)' : 'rgba(0,0,0,0.30)',
    labelBg: isDark ? '#35494f' : '#5a5c69',
    up: isDark ? '#2bb07a' : '#0b9a73',
    down: isDark ? '#ea5b66' : '#e5424f',
    line: isDark ? '#50d2c1' : '#2b55f0',
    warn: isDark ? '#e6b555' : '#b76e00',
    flat: isDark ? '#8b9e9e' : '#696b78',
    surface: isDark ? '#111c20' : '#ffffff',
    lines: isDark ? LINES_DARK : LINES_LIGHT,
    fontFamily: 'system-ui, -apple-system, "Segoe UI", sans-serif',
    fontSize: 13,
    priceFormatter: chartPriceFormatter,
    scaleMargins: { top: 0.14, bottom: 0.08 },
  }
}
