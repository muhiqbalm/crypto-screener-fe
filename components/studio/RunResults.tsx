'use client'

import { useMemo, useState } from 'react'
import { Activity, ListOrdered, Radar, TrendingUp, TriangleAlert } from 'lucide-react'
import { StatTile } from '@/components/ui/stat-tile'
import { DirectionBadge } from '@/components/ui/direction-badge'
import { EmptyState } from '@/components/shell/states'
import { Panel } from '@/components/lab/run/v2-ui'
import { cn } from '@/lib/utils/cn'
import { formatCount, formatNumber, formatPct, formatPrice, formatR, signClass } from '@/lib/utils/format'
import { formatTime, timeframeMs } from '@/lib/utils/time'
import type { StudioRunResponse, StudioSignalNow, StudioTrade } from '@/lib/api/types/studio'
import { EXIT_REASON_LABEL, sortTrades, tradeBars, type TradeSortDir, type TradeSortKey } from '@/lib/studio/trades'
import { StudioEquityChart } from './StudioEquityChart'
import { SortHeader } from './SortHeader'

export function WarningsBox({ warnings }: { warnings: string[] }) {
  if (warnings.length === 0) return null
  return (
    <div role="alert" className="space-y-2 rounded-3xl border border-warn/40 bg-warn/10 p-5">
      <p className="flex items-center gap-2 text-base font-bold text-warn">
        <TriangleAlert className="h-5 w-5" aria-hidden="true" />
        Perhatikan dulu
      </p>
      <ul className="list-disc space-y-1 pl-6 text-sm text-foreground">
        {warnings.map((w, i) => (
          <li key={i}>{w}</li>
        ))}
      </ul>
    </div>
  )
}

export function SignalNowCard({ signal, timeframe }: { signal: StudioSignalNow | null; timeframe: string }) {
  if (!signal) {
    return (
      <div className="flex items-center gap-3 rounded-3xl border border-border bg-card p-5 text-sm text-muted-foreground">
        <Radar className="h-5 w-5 shrink-0" aria-hidden="true" />
        Tidak ada sinyal di candle {timeframe} terakhir yang sudah tutup.
      </div>
    )
  }
  const long = signal.side === 'long'
  return (
    <section
      aria-label="Sinyal sekarang"
      className={cn('space-y-3 rounded-3xl border-2 p-5', long ? 'border-bullish/50 bg-bullish/10' : 'border-bearish/50 bg-bearish/10')}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="eyebrow">Sinyal sekarang</span>
        <DirectionBadge direction={signal.side} size="md" />
        <span className="text-sm text-muted-foreground">candle {formatTime(signal.t)}</span>
      </div>
      {signal.reasons.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {signal.reasons.map((r, i) => (
            <li key={i} className="rounded-full border border-border bg-background/50 px-3 py-1 text-sm">
              {r}
            </li>
          ))}
        </ul>
      )}
      <p className="text-2xs text-muted-foreground">Uji cepat, bukan rekomendasi order. Bot live tidak memakai sinyal ini.</p>
    </section>
  )
}

/** KPI row of a quick run: hasil (return), PF, win rate, max DD, trades, average R. */
export function StatsGrid({ result }: { result: StudioRunResponse }) {
  const s = result.stats
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
      <StatTile size="sm" label="Hasil" value={formatPct(s.total_return_pct, { signed: true })} hint="return total" valueClassName={signClass(s.total_return_pct)} />
      <StatTile size="sm" label="Profit factor" value={formatNumber(s.profit_factor)} valueClassName={s.profit_factor !== null && s.profit_factor < 1 ? 'text-bearish' : undefined} />
      <StatTile size="sm" label="Win rate" value={formatPct(s.win_rate)} />
      <StatTile size="sm" label="Max drawdown" value={formatPct(s.max_drawdown_pct)} valueClassName={s.max_drawdown_pct ? 'text-bearish' : undefined} />
      <StatTile size="sm" label="Trade" value={formatCount(s.trades)} hint={`${formatCount(s.bars)} candle`} />
      <StatTile size="sm" label="Rata-rata R" value={formatR(s.avg_r)} valueClassName={signClass(s.avg_r)} />
    </div>
  )
}

export function TradeTable({
  trades,
  timeframe,
  selected,
  onSelect,
}: {
  trades: StudioTrade[]
  timeframe: string
  selected: number | null
  onSelect: (t: StudioTrade) => void
}) {
  const [key, setKey] = useState<TradeSortKey>('entry_t')
  const [dir, setDir] = useState<TradeSortDir>('desc')
  const ms = timeframeMs(timeframe)
  const step = ms ? ms / 1000 : null
  const rows = useMemo(() => sortTrades(trades, key, dir, step), [trades, key, dir, step])
  const onSort = (k: TradeSortKey) => {
    if (k === key) setDir(dir === 'asc' ? 'desc' : 'asc')
    else {
      setKey(k)
      setDir('desc')
    }
  }

  if (trades.length === 0) {
    return <EmptyState title="Belum ada trade" description="Strategi ini tidak membuka posisi di rentang data ini. Coba longgarkan syarat atau ganti koin/timeframe." />
  }

  return (
    <div className="overflow-x-auto rounded-2xl border border-border">
      <table className="w-full min-w-[920px] whitespace-nowrap text-sm">
        <caption className="sr-only">Daftar trade uji cepat. Klik baris untuk melihatnya di chart beserta garis entry, SL dan TP.</caption>
        <thead className="border-b border-border bg-muted/30 text-2xs">
          <tr>
            <SortHeader label="Masuk" sortKey="entry_t" current={key} dir={dir} onSort={onSort} />
            <SortHeader label="Arah" sortKey="side" current={key} dir={dir} onSort={onSort} />
            <th scope="col" className="px-3 py-2.5 text-right font-semibold text-muted-foreground">Harga masuk</th>
            <th scope="col" className="px-3 py-2.5 text-right font-semibold text-muted-foreground">Harga keluar</th>
            <th scope="col" className="px-3 py-2.5 text-right font-semibold text-muted-foreground">SL</th>
            <th scope="col" className="px-3 py-2.5 text-right font-semibold text-muted-foreground">TP</th>
            <SortHeader label="Hasil" sortKey="pnl_pct" current={key} dir={dir} onSort={onSort} align="right" />
            <SortHeader label="R" sortKey="r_multiple" current={key} dir={dir} onSort={onSort} align="right" />
            <SortHeader label="Lama" sortKey="bars" current={key} dir={dir} onSort={onSort} align="right" />
            <SortHeader label="Keluar karena" sortKey="exit_reason" current={key} dir={dir} onSort={onSort} />
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {rows.map((t) => {
            const bars = tradeBars(t, step)
            return (
              <tr
                key={`${t.entry_t}-${t.side}`}
                onClick={() => onSelect(t)}
                aria-selected={selected === t.entry_t}
                className={cn('cursor-pointer hover:bg-accent/50', selected === t.entry_t && 'bg-accent/60')}
              >
                <td className="px-3 py-2.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      onSelect(t)
                    }}
                    className="num cursor-pointer rounded text-left font-medium underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label={`Lihat trade ${formatTime(t.entry_t)} di chart`}
                  >
                    {formatTime(t.entry_t)}
                  </button>
                </td>
                <td className="px-3 py-2.5">
                  <DirectionBadge direction={t.side} size="xs" />
                </td>
                <td className="num px-3 py-2.5 text-right">{formatPrice(t.entry_price)}</td>
                <td className="num px-3 py-2.5 text-right">{formatPrice(t.exit_price)}</td>
                <td className="num px-3 py-2.5 text-right text-bearish">{formatPrice(t.sl)}</td>
                <td className="num px-3 py-2.5 text-right text-bullish">{formatPrice(t.tp)}</td>
                <td className={cn('num px-3 py-2.5 text-right font-semibold', signClass(t.pnl_pct))}>{formatPct(t.pnl_pct, { signed: true, digits: 2 })}</td>
                <td className={cn('num px-3 py-2.5 text-right', signClass(t.r_multiple))}>{formatR(t.r_multiple)}</td>
                <td className="num px-3 py-2.5 text-right text-muted-foreground">{bars === null ? '—' : `${formatCount(bars)} candle`}</td>
                <td className="px-3 py-2.5 text-muted-foreground">{EXIT_REASON_LABEL[t.exit_reason] ?? t.exit_reason}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/** Quick-backtest results under the chart: warnings, KPI row, current signal, trades, equity. */
export function RunResults({
  result,
  selectedTrade,
  onSelectTrade,
}: {
  result: StudioRunResponse
  selectedTrade: number | null
  onSelectTrade: (t: StudioTrade) => void
}) {
  const s = result.stats
  return (
    <div className="space-y-5">
      <WarningsBox warnings={result.warnings} />
      <StatsGrid result={result} />
      <SignalNowCard signal={result.signal_now} timeframe={result.timeframe} />
      <Panel title="Daftar trade" icon={ListOrdered} description={`${formatCount(result.trades.length)} trade · klik baris untuk melompat ke candle-nya di chart`}>
        <TradeTable trades={result.trades} timeframe={result.timeframe} selected={selectedTrade} onSelect={onSelectTrade} />
      </Panel>
      <Panel
        title="Kurva modal"
        icon={TrendingUp}
        description={`Mulai dari 100 · ${formatTime(s.from_t, { year: true })} sampai ${formatTime(s.to_t, { year: true })}`}
      >
        {result.equity.length > 1 ? (
          <StudioEquityChart points={result.equity} daily={result.timeframe === '1d'} />
        ) : (
          <EmptyState icon={<Activity aria-hidden="true" />} title="Kurva belum ada" description="Belum ada trade, jadi modal tidak berubah." />
        )}
      </Panel>
    </div>
  )
}
