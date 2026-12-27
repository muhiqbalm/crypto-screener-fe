import type { StudioExitReason, StudioTrade } from '@/lib/api/types/studio'

export type TradeSortKey = 'entry_t' | 'side' | 'pnl_pct' | 'r_multiple' | 'exit_reason' | 'bars'
export type TradeSortDir = 'asc' | 'desc'

export const EXIT_REASON_LABEL: Record<StudioExitReason, string> = {
  tp: 'Kena TP',
  sl: 'Kena SL',
  opposite: 'Sinyal berlawanan',
  max_bars: 'Batas candle',
  end: 'Data habis',
}

/** Bars held, from the candle step (null when the step is unknown). */
export function tradeBars(t: Pick<StudioTrade, 'entry_t' | 'exit_t'>, stepSec: number | null): number | null {
  if (!stepSec || stepSec <= 0) return null
  return Math.max(0, Math.round((t.exit_t - t.entry_t) / stepSec))
}

/** Sorted copy of the trade list; nulls last. */
export function sortTrades(trades: StudioTrade[], key: TradeSortKey, dir: TradeSortDir, stepSec: number | null = null): StudioTrade[] {
  const mul = dir === 'asc' ? 1 : -1
  const val = (t: StudioTrade): number | string | null => {
    if (key === 'bars') return tradeBars(t, stepSec)
    if (key === 'side' || key === 'exit_reason') return t[key]
    return t[key]
  }
  return [...trades].sort((a, b) => {
    const va = val(a)
    const vb = val(b)
    const na = va === null || (typeof va === 'number' && !Number.isFinite(va))
    const nb = vb === null || (typeof vb === 'number' && !Number.isFinite(vb))
    if (na && nb) return a.entry_t - b.entry_t
    if (na) return 1
    if (nb) return -1
    const c = typeof va === 'string' ? va.localeCompare(String(vb)) : (va as number) - (vb as number)
    return c !== 0 ? c * mul : a.entry_t - b.entry_t
  })
}
