'use client'

import { Loader2, Play, Search, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ErrorState } from '@/components/shell/states'
import { formatCount } from '@/lib/utils/format'
import { TF_LABEL, parseTf } from '@/lib/chart/params'
import type { StudioCatalog } from '@/lib/api/types/studio'
import { StrategyBuilder } from './StrategyBuilder'
import { BAR_OPTIONS, CUSTOM_PRESET, type StrategyWorkspace } from './useStrategyWorkspace'

const SELECT =
  'flex h-11 w-full rounded-xl border border-input bg-transparent px-3 text-base shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

/** "4h" → "4h", "1d" → "1D" (the chart's own button text). */
export function tfShort(tf: string): string {
  const t = parseTf(tf)
  return t ? TF_LABEL[t].short : tf
}

/** Timeframes the strategy engine covers, as switch buttons (the chart's timeframe is the run's). */
export function TimeframeSwitch({ timeframes, onPick, what }: { timeframes: string[]; onPick: (tf: string) => void; what: string }) {
  return (
    <div role="note" className="space-y-2 rounded-2xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm">
      <p className="flex items-start gap-2">
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden="true" />
        <span>
          {what} tersedia di timeframe {timeframes.map(tfShort).join(', ')}. Pindah timeframe chart:
        </span>
      </p>
      <div className="flex flex-wrap gap-2">
        {timeframes.map((tf) => (
          <Button key={tf} variant="outline" size="sm" className="h-11 min-w-11 lg:h-9" onClick={() => onPick(tf)}>
            {tfShort(tf)}
          </Button>
        ))}
      </div>
    </div>
  )
}

/**
 * Strategi tab of the chart side panel (was Studio strategi): preset, candle
 * count, the rule builder (entry, filters, SL / TP, fees) and Jalankan. The run
 * uses the chart's coin and timeframe; zones and markers land on the chart,
 * results under it.
 */
export function StrategyTab({
  catalog,
  ws,
  symbol,
  timeframe,
  onPickTimeframe,
  onFindCoins,
  onBackToRun,
}: {
  catalog: StudioCatalog
  ws: StrategyWorkspace
  symbol: string
  timeframe: string
  onPickTimeframe: (tf: string) => void
  onFindCoins: () => void
  /** Go back to the coin / timeframe of the last run (when the chart moved away). */
  onBackToRun: (symbol: string, timeframe: string) => void
}) {
  const supported = catalog.timeframes.includes(timeframe)
  const coin = symbol.replace(/USDT$/, '')
  const runLabel = `Jalankan di ${coin} ${tfShort(timeframe)}`
  const last = ws.lastRun
  const onOtherChart = Boolean(ws.result && last && (last.symbol !== symbol || last.timeframe !== timeframe))
  const stale = Boolean(ws.result && last && !onOtherChart && last.fp !== ws.fp)

  const runButton = (className?: string) => (
    <Button size="lg" onClick={() => ws.runOn(symbol, timeframe)} disabled={ws.runPending || !supported} className={className}>
      {ws.runPending ? <Loader2 className="animate-spin" /> : <Play />}
      {runLabel}
    </Button>
  )

  return (
    <div className="space-y-5">
      {!supported && <TimeframeSwitch timeframes={catalog.timeframes} onPick={onPickTimeframe} what="Uji strategi" />}

      <div className="grid grid-cols-1 gap-4">
        <div className="space-y-1">
          <label htmlFor="studio-preset" className="text-sm font-medium">
            Preset strategi
          </label>
          <select id="studio-preset" value={ws.preset ? ws.presetId : CUSTOM_PRESET} onChange={(e) => ws.pickPreset(e.target.value)} className={SELECT}>
            {catalog.presets.map((p) => (
              <option key={p.id} value={p.id} className="bg-popover">
                {p.name}
                {p.id === ws.presetId && ws.presetEdited ? ' (diubah)' : ''}
              </option>
            ))}
            <option value={CUSTOM_PRESET} className="bg-popover">
              Racikan sendiri
            </option>
          </select>
          {ws.preset?.description && <p className="pt-1 text-sm text-muted-foreground">{ws.preset.description}</p>}
        </div>
        <div className="space-y-1">
          <label htmlFor="studio-bars" className="text-sm font-medium">
            Jumlah candle uji
          </label>
          <select id="studio-bars" value={ws.bars} onChange={(e) => ws.setBars(Number(e.target.value))} className={SELECT}>
            {BAR_OPTIONS.map((b) => (
              <option key={b} value={b} className="bg-popover">
                {formatCount(b)}
              </option>
            ))}
          </select>
          {ws.bars > 1000 && (
            <p className="pt-1 text-2xs text-muted-foreground">
              Chart menampilkan {formatCount(1000)} candle terakhir. Trade yang lebih lama tetap ada di daftar trade.
            </p>
          )}
        </div>
        {runButton('h-12 w-full gap-2')}
      </div>

      {ws.runError && (
        <ErrorState
          title={ws.runError.title}
          message={ws.runError.message}
          onRetry={() => ws.runOn(symbol, timeframe)}
          className="rounded-3xl border border-bearish/30 bg-card"
          compact
        />
      )}
      {onOtherChart && last && (
        <div role="note" className="space-y-2 rounded-2xl bg-muted/40 px-4 py-3 text-sm">
          <p>
            Hasil uji terakhir untuk <span className="num font-semibold">{last.symbol} {tfShort(last.timeframe)}</span>. Klik Jalankan untuk menguji
            koin ini.
          </p>
          <Button variant="outline" size="sm" className="h-11 lg:h-9" onClick={() => onBackToRun(last.symbol, last.timeframe)}>
            Kembali ke {last.symbol.replace(/USDT$/, '')} {tfShort(last.timeframe)}
          </Button>
        </div>
      )}
      {stale && <p className="text-sm text-warn">Setting berubah sejak uji terakhir. Klik Jalankan lagi.</p>}

      {ws.builder && <StrategyBuilder catalog={catalog} value={ws.builder} onChange={ws.setBuilder} errors={ws.errors} />}

      <div className="grid grid-cols-1 gap-2">
        {runButton('h-12 w-full gap-2')}
        <Button variant="outline" size="lg" onClick={onFindCoins} className="h-12 w-full gap-2">
          <Search />
          Cari koin lain yang bersinyal
        </Button>
      </div>
    </div>
  )
}
