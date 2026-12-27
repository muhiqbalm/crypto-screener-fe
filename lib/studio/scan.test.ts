import { describe, expect, it } from 'vitest'
import type { StudioScanRow } from '@/lib/api/types/studio'
import { filterScanRows, isScanActive, SCAN_POLL_MS, scanPollInterval, sortScanRows } from './scan'

const row = (symbol: string, over: Partial<StudioScanRow> = {}): StudioScanRow => ({
  symbol,
  quote_volume_24h: 1e9,
  last_price: 1,
  signal_now: null,
  bars_since_last_signal: 5,
  stats: { trades: 10, win_rate: 50, profit_factor: 1.2, total_return_pct: 3, max_drawdown_pct: 4 },
  ...over,
})

describe('scan polling', () => {
  it('polls every 2–3 s while queued or running', () => {
    expect(SCAN_POLL_MS).toBeGreaterThanOrEqual(2000)
    expect(SCAN_POLL_MS).toBeLessThanOrEqual(3000)
    expect(scanPollInterval({ status: 'queued' })).toBe(SCAN_POLL_MS)
    expect(scanPollInterval({ status: 'running' })).toBe(SCAN_POLL_MS)
    expect(scanPollInterval(undefined)).toBe(SCAN_POLL_MS)
  })

  it('stops on done, error, cancelled and after a failed request', () => {
    expect(scanPollInterval({ status: 'done' })).toBe(false)
    expect(scanPollInterval({ status: 'error' })).toBe(false)
    expect(scanPollInterval({ status: 'cancelled' })).toBe(false)
    expect(scanPollInterval({ status: 'running' }, true)).toBe(false)
    expect(isScanActive('done')).toBe(false)
  })
})

describe('scan table', () => {
  const rows = [
    row('AAAUSDT', { stats: { trades: 3, win_rate: null, profit_factor: null, total_return_pct: -2, max_drawdown_pct: 9 } }),
    row('BBBUSDT', { signal_now: { side: 'short', t: 1, reasons: [] }, bars_since_last_signal: 0 }),
    row('CCCUSDT', { signal_now: { side: 'long', t: 1, reasons: [] }, bars_since_last_signal: 0, stats: { trades: 20, win_rate: 60, profit_factor: 2, total_return_pct: 9, max_drawdown_pct: 3 } }),
  ]

  it('sorts by signal (long, short, none) and by numbers with nulls last in both directions', () => {
    expect(sortScanRows(rows, 'signal', 'desc').map((r) => r.symbol)).toEqual(['CCCUSDT', 'BBBUSDT', 'AAAUSDT'])
    expect(sortScanRows(rows, 'win_rate', 'desc').map((r) => r.symbol)).toEqual(['CCCUSDT', 'BBBUSDT', 'AAAUSDT'])
    expect(sortScanRows(rows, 'win_rate', 'asc').map((r) => r.symbol)).toEqual(['BBBUSDT', 'CCCUSDT', 'AAAUSDT'])
    expect(sortScanRows(rows, 'total_return_pct', 'asc')[0].symbol).toBe('AAAUSDT')
  })

  it('filters to rows with a signal now', () => {
    expect(filterScanRows(rows, true).map((r) => r.symbol)).toEqual(['BBBUSDT', 'CCCUSDT'])
    expect(filterScanRows(rows, false)).toHaveLength(3)
  })
})
