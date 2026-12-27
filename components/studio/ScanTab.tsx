'use client'

import { useMemo, useState } from 'react'
import { Ban, ChevronDown, Grid3x3, History, Loader2, Play } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/segmented'
import { ProgressBar } from '@/components/ui/progress-bar'
import { CoinAvatar } from '@/components/ui/coin-avatar'
import { DirectionBadge } from '@/components/ui/direction-badge'
import { Skeleton } from '@/components/ui/skeleton'
import { EmptyState, ErrorState } from '@/components/shell/states'
import { Panel } from '@/components/lab/run/v2-ui'
import { Checkbox } from '@/components/lab/Section'
import { cn } from '@/lib/utils/cn'
import { formatCount, formatNumber, formatPct, formatUsdCompact, signClass } from '@/lib/utils/format'
import { formatAge, formatTime } from '@/lib/utils/time'
import type { StudioScan, StudioScanRow, StudioUniverseId } from '@/lib/api/types/studio'
import {
  filterScanRows,
  isScanActive,
  SCAN_STATUS_LABEL,
  sortScanRows,
  UNIVERSE_LABEL,
  UNIVERSE_OPTIONS,
  type ScanSortKey,
  type SortDir,
} from '@/lib/studio/scan'
import { useCancelStudioScan, useStudioScan, useStudioScans } from '@/lib/queries/studio'
import { studioErrorMessage } from '@/lib/studio/errors'
import { SortHeader } from './SortHeader'

const SELECT =
  'flex h-10 w-full rounded-xl border border-input bg-transparent px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

export function ScanResultsTable({ rows, onOpen }: { rows: StudioScanRow[]; onOpen: (row: StudioScanRow) => void }) {
  const [key, setKey] = useState<ScanSortKey>('signal')
  const [dir, setDir] = useState<SortDir>('desc')
  const [onlySignals, setOnlySignals] = useState(false)
  const sorted = useMemo(() => sortScanRows(filterScanRows(rows, onlySignals), key, dir), [rows, onlySignals, key, dir])
  const withSignal = rows.filter((r) => r.signal_now).length
  const onSort = (k: ScanSortKey) => {
    if (k === key) setDir(dir === 'asc' ? 'desc' : 'asc')
    else {
      setKey(k)
      setDir(k === 'symbol' || k === 'bars_since' || k === 'max_drawdown_pct' ? 'asc' : 'desc')
    }
  }
  const h = { current: key, dir, onSort }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
          <Checkbox checked={onlySignals} onChange={(e) => setOnlySignals(e.target.checked)} />
          Hanya yang ada sinyal sekarang
          <span className="num text-muted-foreground">({formatCount(withSignal)})</span>
        </label>
        <span className="text-2xs text-muted-foreground">Klik baris untuk membuka koinnya di tab Chart.</span>
      </div>
      {sorted.length === 0 ? (
        <EmptyState
          title={onlySignals ? 'Tidak ada sinyal sekarang' : 'Belum ada hasil'}
          description={onlySignals ? 'Belum ada koin yang memberi sinyal di candle terakhir. Matikan filter untuk melihat semua.' : 'Hasil muncul di sini sambil scan berjalan.'}
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full min-w-[860px] whitespace-nowrap text-sm">
            <caption className="sr-only">Hasil scan per koin. Klik baris untuk membuka di chart.</caption>
            <thead className="border-b border-border bg-muted/30 text-2xs">
              <tr>
                <SortHeader label="Koin" sortKey="symbol" {...h} />
                <SortHeader label="Sinyal sekarang" sortKey="signal" {...h} />
                <SortHeader label="Candle sejak sinyal" sortKey="bars_since" {...h} align="right" />
                <SortHeader label="Trade" sortKey="trades" {...h} align="right" />
                <SortHeader label="Win rate" sortKey="win_rate" {...h} align="right" />
                <SortHeader label="PF" sortKey="profit_factor" {...h} align="right" />
                <SortHeader label="Return" sortKey="total_return_pct" {...h} align="right" />
                <SortHeader label="Max DD" sortKey="max_drawdown_pct" {...h} align="right" />
                <SortHeader label="Volume 24j" sortKey="quote_volume_24h" {...h} align="right" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {sorted.map((r) => (
                <tr key={r.symbol} onClick={() => onOpen(r)} className="cursor-pointer hover:bg-accent/50">
                  <td className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onOpen(r)
                      }}
                      aria-label={`Buka ${r.symbol} di chart`}
                      className="num inline-flex cursor-pointer items-center gap-2 rounded font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <CoinAvatar symbol={r.symbol} size="sm" />
                      {r.symbol}
                    </button>
                  </td>
                  <td className="px-3 py-2.5">
                    {r.signal_now ? (
                      <span title={r.signal_now.reasons.join(' · ')}>
                        <DirectionBadge direction={r.signal_now.side} size="xs" label={r.signal_now.side === 'long' ? 'Long' : 'Short'} />
                      </span>
                    ) : (
                      <span className="text-muted-foreground" aria-label="Tidak ada sinyal">
                        –
                      </span>
                    )}
                  </td>
                  <td className="num px-3 py-2.5 text-right">{r.bars_since_last_signal === null ? '—' : formatCount(r.bars_since_last_signal)}</td>
                  <td className="num px-3 py-2.5 text-right">{formatCount(r.stats?.trades)}</td>
                  <td className="num px-3 py-2.5 text-right">{formatPct(r.stats?.win_rate)}</td>
                  <td className={cn('num px-3 py-2.5 text-right', r.stats?.profit_factor !== null && (r.stats?.profit_factor ?? 1) < 1 && 'text-bearish')}>
                    {formatNumber(r.stats?.profit_factor)}
                  </td>
                  <td className={cn('num px-3 py-2.5 text-right font-semibold', signClass(r.stats?.total_return_pct))}>
                    {formatPct(r.stats?.total_return_pct, { signed: true })}
                  </td>
                  <td className="num px-3 py-2.5 text-right">{formatPct(r.stats?.max_drawdown_pct)}</td>
                  <td className="num px-3 py-2.5 text-right text-muted-foreground">{formatUsdCompact(r.quote_volume_24h)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function ActiveScan({
  scanId,
  onOpen,
}: {
  scanId: number
  onOpen: (row: StudioScanRow, scan: StudioScan) => void
}) {
  const q = useStudioScan(scanId)
  const cancel = useCancelStudioScan()
  const scan = q.data
  if (q.isPending) return <Skeleton className="h-48 w-full rounded-3xl" />
  if (q.error || !scan) {
    const m = studioErrorMessage(q.error)
    return <ErrorState title={m.title} message={m.message} onRetry={() => q.refetch()} compact />
  }
  const active = isScanActive(scan.status)
  const { done, total } = scan.progress ?? { done: 0, total: 0 }
  const errors = scan.errors ?? []
  return (
    <Panel
      title={`Scan #${scan.scan_id}`}
      icon={Grid3x3}
      tone="lab"
      description={`${UNIVERSE_LABEL[scan.universe] ?? scan.universe} · ${scan.timeframe}${scan.bars ? ` · ${formatCount(scan.bars)} candle` : ''} · dibuat ${formatTime(scan.created_at)}`}
      aside={
        active ? (
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 text-bearish"
            disabled={cancel.isPending}
            onClick={() => cancel.mutate(scan.scan_id)}
          >
            <Ban />
            Batalkan
          </Button>
        ) : (
          <span className={cn('font-semibold', scan.status === 'done' ? 'text-bullish' : scan.status === 'error' ? 'text-bearish' : 'text-muted-foreground')}>
            {SCAN_STATUS_LABEL[scan.status] ?? scan.status}
          </span>
        )
      }
    >
      <div className="space-y-5">
        {scan.status === 'error' && (
          <div role="alert" className="rounded-2xl border border-bearish/40 bg-bearish/10 px-4 py-3 text-sm">
            <p className="font-semibold text-bearish">Scan gagal</p>
            <p>{scan.error || 'Scan berhenti karena ada masalah di server. Coba mulai lagi sebentar lagi.'}</p>
          </div>
        )}
        <div aria-live="polite">
          <ProgressBar
            value={done}
            max={total || 1}
            tone="lab"
            label={active ? (scan.status === 'queued' ? 'Antri, menunggu giliran…' : 'Scan berjalan…') : 'Progres scan'}
            showValue
            valueText={`${formatCount(done)} / ${formatCount(total)} koin`}
          />
          {cancel.error && <p className="mt-2 text-sm text-bearish">{studioErrorMessage(cancel.error).message}</p>}
        </div>
        <ScanResultsTable rows={scan.results ?? []} onOpen={(r) => onOpen(r, scan)} />
        {errors.length > 0 && (
          <details className="group rounded-2xl border border-border">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm [&::-webkit-details-marker]:hidden">
              <span>
                <span className="font-semibold text-warn">{formatCount(errors.length)} koin gagal diproses</span>
                <span className="text-muted-foreground"> · biasanya data kurang</span>
              </span>
              <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <ul className="max-h-64 divide-y divide-border/60 overflow-y-auto px-4 pb-3 text-sm">
              {errors.map((e) => (
                <li key={e.symbol} className="flex flex-wrap justify-between gap-2 py-2">
                  <span className="num font-semibold">{e.symbol}</span>
                  <span className="text-muted-foreground">{e.message}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </Panel>
  )
}

function RecentStudioScans({ activeId, onPick }: { activeId: number | null; onPick: (id: number) => void }) {
  const q = useStudioScans()
  const scans = q.data ?? []
  return (
    <Panel title="Scan sebelumnya" icon={History} tone="muted" description="20 terakhir milikmu.">
      {q.isPending ? (
        <Skeleton className="h-32 w-full rounded-2xl" />
      ) : q.error ? (
        <ErrorState title="Daftar scan gagal dimuat" message={studioErrorMessage(q.error).message} onRetry={() => q.refetch()} compact />
      ) : scans.length === 0 ? (
        <EmptyState title="Belum ada scan" description="Atur strategi di tab Chart, pilih kumpulan koin, lalu mulai scan." />
      ) : (
        <ul className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border">
          {scans.map((s) => (
            <li key={s.scan_id}>
              <button
                type="button"
                onClick={() => onPick(s.scan_id)}
                aria-current={s.scan_id === activeId ? 'true' : undefined}
                className={cn(
                  'flex min-h-14 w-full cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-left text-sm hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  s.scan_id === activeId && 'bg-accent/60',
                )}
              >
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="num font-semibold">#{s.scan_id}</span>
                  <span>
                    {UNIVERSE_LABEL[s.universe] ?? s.universe} · {s.timeframe}
                  </span>
                  <span className="text-muted-foreground" title={formatTime(s.created_at, { year: true })}>
                    {formatAge(s.created_at)}
                  </span>
                </span>
                <span className={cn('text-sm', isScanActive(s.status) ? 'text-info' : s.status === 'error' ? 'text-bearish' : 'text-muted-foreground')}>
                  {SCAN_STATUS_LABEL[s.status] ?? s.status}
                  {isScanActive(s.status) && ` ${s.progress?.done ?? 0}/${s.progress?.total ?? 0}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

/**
 * Scan koin tab: one strategy (the builder's) across many perps. Start a scan,
 * watch it fill in (polling), cancel, sort / filter the table, open a row in
 * the Chart tab.
 */
export function ScanTab({
  universe,
  onUniverse,
  timeframe,
  timeframes,
  onTimeframe,
  strategyLabel,
  onStart,
  starting,
  startError,
  activeScanId,
  onPickScan,
  onOpen,
}: {
  universe: StudioUniverseId
  onUniverse: (u: StudioUniverseId) => void
  timeframe: string
  timeframes: string[]
  onTimeframe: (tf: string) => void
  strategyLabel: string
  onStart: () => void
  starting: boolean
  startError: { title: string; message: string } | null
  activeScanId: number | null
  onPickScan: (id: number) => void
  onOpen: (row: StudioScanRow, scan: StudioScan) => void
}) {
  return (
    <div className="space-y-6">
      <Panel title="Scan banyak koin" icon={Grid3x3} tone="lab" description="Strategi yang sama dengan tab Chart, dijalankan di banyak koin sekaligus.">
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_200px]">
            <div className="space-y-2">
              <span className="text-sm font-medium">Kumpulan koin</span>
              <div className="overflow-x-auto">
                <Segmented aria-label="Kumpulan koin" options={UNIVERSE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))} value={universe} onChange={onUniverse} />
              </div>
            </div>
            <div className="space-y-1">
              <label htmlFor="studio-scan-tf" className="text-sm font-medium">
                Timeframe
              </label>
              <select id="studio-scan-tf" value={timeframe} onChange={(e) => onTimeframe(e.target.value)} className={SELECT}>
                {timeframes.map((tf) => (
                  <option key={tf} value={tf} className="bg-popover">
                    {tf}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="rounded-2xl bg-muted/40 px-4 py-3 text-sm text-muted-foreground">
            Strategi: <span className="font-semibold text-foreground">{strategyLabel}</span>. Ubah di tab Chart.
          </p>
          {startError && (
            <div role="alert" className="rounded-2xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm">
              <p className="font-semibold text-warn">{startError.title}</p>
              <p>{startError.message}</p>
            </div>
          )}
          <Button size="lg" onClick={onStart} disabled={starting} className="gap-2">
            {starting ? <Loader2 className="animate-spin" /> : <Play />}
            Mulai scan
          </Button>
        </div>
      </Panel>
      {activeScanId !== null && <ActiveScan key={activeScanId} scanId={activeScanId} onOpen={onOpen} />}
      <RecentStudioScans activeId={activeScanId} onPick={onPickScan} />
    </div>
  )
}
