/**
 * Studio scanner helpers (pure): polling stop conditions, sorting and
 * filtering of scan rows, universe labels.
 */
import type { StudioScan, StudioScanRow, StudioScanStatus, StudioUniverseId } from '@/lib/api/types/studio'

/** Poll every 2.5 s while a scan is queued or running (brief: 2–3 s). */
export const SCAN_POLL_MS = 2_500

export function isScanActive(status: StudioScanStatus | undefined | null): boolean {
  return status === 'queued' || status === 'running'
}

/**
 * refetchInterval for the scan detail query: keep polling while the scan is
 * active, stop on done / error / cancelled, and stop after an error response
 * (a 404 or 403 will not fix itself by polling).
 */
export function scanPollInterval(scan: Pick<StudioScan, 'status'> | undefined, hasError = false): number | false {
  if (hasError) return false
  if (!scan) return SCAN_POLL_MS
  return isScanActive(scan.status) ? SCAN_POLL_MS : false
}

export const UNIVERSE_OPTIONS: { value: StudioUniverseId; label: string; top: number | null }[] = [
  { value: 'bmtm29', label: 'BMTM 29', top: null },
  { value: 'top50', label: 'Top 50', top: 50 },
  { value: 'top100', label: 'Top 100', top: 100 },
  { value: 'top200', label: 'Top 200', top: 200 },
]

export const UNIVERSE_LABEL: Record<StudioUniverseId, string> = {
  bmtm29: 'BMTM 29',
  top50: 'Top 50',
  top100: 'Top 100',
  top200: 'Top 200',
}

export const SCAN_STATUS_LABEL: Record<StudioScanStatus, string> = {
  queued: 'Antri',
  running: 'Berjalan',
  done: 'Selesai',
  error: 'Gagal',
  cancelled: 'Dibatalkan',
}

export type ScanSortKey =
  | 'symbol'
  | 'signal'
  | 'bars_since'
  | 'trades'
  | 'win_rate'
  | 'profit_factor'
  | 'total_return_pct'
  | 'max_drawdown_pct'
  | 'quote_volume_24h'

export type SortDir = 'asc' | 'desc'

function sortValue(r: StudioScanRow, key: ScanSortKey): number | string | null {
  switch (key) {
    case 'symbol':
      return r.symbol
    case 'signal':
      // Rows with a signal first (long, then short), then the rest.
      return r.signal_now ? (r.signal_now.side === 'long' ? 2 : 1) : 0
    case 'bars_since':
      return r.bars_since_last_signal
    case 'trades':
      return r.stats?.trades ?? null
    case 'quote_volume_24h':
      return r.quote_volume_24h
    default:
      return r.stats?.[key] ?? null
  }
}

/** Sorted copy. Missing values (null / NaN) always go last, whatever the direction. */
export function sortScanRows(rows: StudioScanRow[], key: ScanSortKey, dir: SortDir): StudioScanRow[] {
  const mul = dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const va = sortValue(a, key)
    const vb = sortValue(b, key)
    const na = va === null || (typeof va === 'number' && !Number.isFinite(va))
    const nb = vb === null || (typeof vb === 'number' && !Number.isFinite(vb))
    if (na && nb) return a.symbol.localeCompare(b.symbol)
    if (na) return 1
    if (nb) return -1
    const c = typeof va === 'string' ? va.localeCompare(String(vb)) : (va as number) - (vb as number)
    return c !== 0 ? c * mul : a.symbol.localeCompare(b.symbol)
  })
}

export function filterScanRows(rows: StudioScanRow[], onlySignals: boolean): StudioScanRow[] {
  return onlySignals ? rows.filter((r) => r.signal_now !== null && r.signal_now !== undefined) : rows
}
