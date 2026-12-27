'use client'

import { useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { CandlestickChart, Grid3x3, Loader2, Play, SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { EmptyState, ErrorState } from '@/components/shell/states'
import { Panel } from '@/components/lab/run/v2-ui'
import { notify } from '@/lib/utils/toast'
import { formatCount } from '@/lib/utils/format'
import { useSession } from '@/lib/utils/use-session'
import type { StrategySpec, StudioCatalog, StudioRunResponse, StudioScan, StudioScanRow, StudioTrade, StudioUniverseId } from '@/lib/api/types/studio'
import {
  BLANK_SPEC,
  builderToSpec,
  specFingerprint,
  specSummary,
  specToBuilder,
  type BuilderState,
} from '@/lib/studio/builder'
import { drawingsStorageKey } from '@/lib/chart/drawings/model'
import { parseSymbol } from '@/lib/chart/params'
import { studioErrorMessage } from '@/lib/studio/errors'
import { useCreateStudioScan, useStudioCatalog, useStudioRun, useStudioUniverse } from '@/lib/queries/studio'
import { CoinPicker } from './CoinPicker'
import { StrategyBuilder } from './StrategyBuilder'
import { RunResults } from './RunResults'
import { ScanTab } from './ScanTab'
import { StudioChart, type ChartFocus } from './chart/StudioChart'

const SELECT =
  'flex h-11 w-full rounded-xl border border-input bg-transparent px-3 text-base shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

const BAR_OPTIONS = [500, 1000, 2000, 3000]
const DEFAULT_SYMBOL = 'ETHUSDT'
const CUSTOM = '__custom'
/** Scans accept 300..1500 bars (KONTRAK-STUDIO.md). */
const SCAN_MAX_BARS = 1500

function defaultTimeframe(catalog: StudioCatalog, fromUrl?: string | null): string {
  const tf = fromUrl?.trim().toLowerCase()
  if (tf && catalog.timeframes.includes(tf)) return tf
  return catalog.timeframes.includes('4h') ? '4h' : (catalog.timeframes[0] ?? '4h')
}

function initialBuilder(catalog: StudioCatalog): { builder: BuilderState; presetId: string; base: string } {
  const preset = catalog.presets[0]
  const builder = specToBuilder(preset?.strategy ?? BLANK_SPEC, catalog)
  return { builder, presetId: preset?.id ?? CUSTOM, base: specFingerprint(builderToSpec(builder, catalog).spec) }
}

function StudioWorkspace({ catalog }: { catalog: StudioCatalog }) {
  const session = useSession()
  const universeQ = useStudioUniverse(200)
  const run = useStudioRun()
  const createScan = useCreateStudioScan()

  const [tab, setTab] = useState<'chart' | 'scan'>('chart')
  // Opened from Pasar → Chart ("Uji strategi di Studio"): start on that coin and timeframe.
  const search = useSearchParams()
  const [symbol, setSymbol] = useState(() => parseSymbol(search.get('symbol')) ?? DEFAULT_SYMBOL)
  const [timeframe, setTimeframe] = useState(() => defaultTimeframe(catalog, search.get('tf')))
  const [bars, setBars] = useState(1000)
  const [init] = useState(() => initialBuilder(catalog))
  const [builder, setBuilder] = useState<BuilderState>(init.builder)
  const [presetId, setPresetId] = useState(init.presetId)
  const [presetBase, setPresetBase] = useState(init.base)
  const [showErrors, setShowErrors] = useState(false)

  const [result, setResult] = useState<StudioRunResponse | null>(null)
  const [lastRun, setLastRun] = useState<{ symbol: string; timeframe: string; fp: string } | null>(null)
  const [focus, setFocus] = useState<ChartFocus | null>(null)
  const [selectedTrade, setSelectedTrade] = useState<number | null>(null)

  const [universe, setUniverse] = useState<StudioUniverseId>('top100')
  const [activeScanId, setActiveScanId] = useState<number | null>(null)
  const [scanSpecs, setScanSpecs] = useState<Record<number, StrategySpec>>({})
  const chartTopRef = useRef<HTMLDivElement>(null)
  const chartBoxRef = useRef<HTMLDivElement>(null)

  const converted = useMemo(() => builderToSpec(builder, catalog), [builder, catalog])
  const fp = specFingerprint(converted.spec)
  const hasErrors = Object.keys(converted.errors).length > 0
  const errors = showErrors ? converted.errors : {}
  const preset = catalog.presets.find((p) => p.id === presetId)
  const presetEdited = Boolean(preset) && fp !== presetBase
  const strategyLabel = `${preset ? `${preset.name}${presetEdited ? ' (diubah)' : ''}` : 'Racikan sendiri'} · ${specSummary(converted.spec)}`

  const stale = result !== null && lastRun !== null && (lastRun.fp !== fp || lastRun.symbol !== symbol || lastRun.timeframe !== timeframe)

  const runWith = (sym: string, tf: string, spec: StrategySpec) => {
    setFocus(null)
    setSelectedTrade(null)
    run.mutate(
      { symbol: sym, timeframe: tf, bars, strategy: spec },
      {
        onSuccess: (data) => {
          setResult(data)
          setLastRun({ symbol: sym, timeframe: tf, fp: specFingerprint(spec) })
        },
      },
    )
  }

  const validSpec = (): StrategySpec | null => {
    if (hasErrors) {
      setShowErrors(true)
      notify.error('Ada isian strategi yang perlu dicek dulu.')
      return null
    }
    return converted.spec
  }

  const onRun = () => {
    const spec = validSpec()
    if (spec) runWith(symbol, timeframe, spec)
  }

  const pickPreset = (id: string) => {
    setPresetId(id)
    const p = catalog.presets.find((x) => x.id === id)
    if (!p) return
    const next = specToBuilder(p.strategy, catalog)
    setBuilder(next)
    setPresetBase(specFingerprint(builderToSpec(next, catalog).spec))
    setShowErrors(false)
  }

  const onStartScan = () => {
    const spec = validSpec()
    if (!spec) {
      setTab('chart')
      return
    }
    createScan.mutate(
      { timeframe, universe, bars: Math.min(bars, SCAN_MAX_BARS), strategy: spec },
      {
        onSuccess: (res) => {
          setActiveScanId(res.scan_id)
          setScanSpecs((m) => ({ ...m, [res.scan_id]: spec }))
        },
      },
    )
  }

  const openFromScan = (row: StudioScanRow, scan: StudioScan) => {
    // The scan detail echoes its (normalised) strategy; older payloads fall back to what we sent.
    const known = scan.strategy ?? scanSpecs[scan.scan_id]
    const spec = known ?? (hasErrors ? null : converted.spec)
    if (known && specFingerprint(known) !== fp) {
      setBuilder(specToBuilder(known, catalog))
      setPresetId(CUSTOM)
    }
    setSymbol(row.symbol)
    setTimeframe(scan.timeframe)
    setTab('chart')
    chartTopRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
    if (spec) runWith(row.symbol, scan.timeframe, spec)
    else {
      setShowErrors(true)
      notify.error('Ada isian strategi yang perlu dicek dulu.')
    }
  }

  const onSelectTrade = (t: StudioTrade) => {
    setSelectedTrade(t.entry_t)
    setFocus({ t: t.entry_t, nonce: Date.now(), trade: t })
    chartBoxRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
  }

  const runError = run.error ? studioErrorMessage(run.error, { tooMany: 'Uji lain masih berjalan atau terlalu sering. Tunggu beberapa detik lalu coba lagi.' }) : null
  const scanError = createScan.error
    ? studioErrorMessage(createScan.error, { tooMany: 'Scan lain masih jalan. Tunggu sampai selesai atau batalkan dulu.' })
    : null

  return (
    <Tabs value={tab} onValueChange={(v) => setTab(v as 'chart' | 'scan')} className="space-y-6">
      <TabsList aria-label="Tampilan Studio" className="h-12 rounded-full p-1">
        <TabsTrigger value="chart" className="h-10 gap-2 rounded-full px-5 text-base">
          <CandlestickChart className="h-4 w-4" aria-hidden="true" />
          Chart
        </TabsTrigger>
        <TabsTrigger value="scan" className="h-10 gap-2 rounded-full px-5 text-base">
          <Grid3x3 className="h-4 w-4" aria-hidden="true" />
          Scan koin
        </TabsTrigger>
      </TabsList>

      <TabsContent value="chart" className="mt-0 space-y-6">
        <div ref={chartTopRef} className="scroll-mt-24 rounded-3xl border bg-card p-5 sm:p-6">
          <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1.3fr)_140px_140px_minmax(0,1.3fr)_auto]">
            <CoinPicker
              value={symbol}
              onChange={setSymbol}
              universe={universeQ.data?.symbols ?? []}
              loading={universeQ.isPending}
              failed={universeQ.isError}
            />
            <div className="space-y-1">
              <label htmlFor="studio-tf" className="text-sm font-medium">
                Timeframe
              </label>
              <select id="studio-tf" value={timeframe} onChange={(e) => setTimeframe(e.target.value)} className={SELECT}>
                {catalog.timeframes.map((tf) => (
                  <option key={tf} value={tf} className="bg-popover">
                    {tf}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="studio-bars" className="text-sm font-medium">
                Jumlah candle
              </label>
              <select id="studio-bars" value={bars} onChange={(e) => setBars(Number(e.target.value))} className={SELECT}>
                {BAR_OPTIONS.map((b) => (
                  <option key={b} value={b} className="bg-popover">
                    {formatCount(b)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="studio-preset" className="text-sm font-medium">
                Preset strategi
              </label>
              <select id="studio-preset" value={preset ? presetId : CUSTOM} onChange={(e) => pickPreset(e.target.value)} className={SELECT}>
                {catalog.presets.map((p) => (
                  <option key={p.id} value={p.id} className="bg-popover">
                    {p.name}
                    {p.id === presetId && presetEdited ? ' (diubah)' : ''}
                  </option>
                ))}
                <option value={CUSTOM} className="bg-popover">
                  Racikan sendiri
                </option>
              </select>
            </div>
            <Button size="lg" onClick={onRun} disabled={run.isPending} className="h-11 gap-2">
              {run.isPending ? <Loader2 className="animate-spin" /> : <Play />}
              Jalankan
            </Button>
          </div>
          {preset?.description && <p className="mt-3 text-sm text-muted-foreground">{preset.description}</p>}
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(340px,420px)]">
          <div className="min-w-0 space-y-5">
            {runError && (
              <ErrorState title={runError.title} message={runError.message} onRetry={onRun} className="rounded-3xl border border-bearish/30 bg-card" compact />
            )}
            {result ? (
              <div className="space-y-5" aria-busy={run.isPending}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="display text-xl font-bold">
                      {result.symbol} · {result.timeframe}
                    </h2>
                    <Button asChild variant="outline" size="sm" className="gap-1.5">
                      <Link href={`/chart?symbol=${result.symbol}&tf=${result.timeframe}`}>
                        <CandlestickChart className="h-4 w-4" aria-hidden="true" />
                        Buka di Chart
                      </Link>
                    </Button>
                  </div>
                  {run.isPending ? (
                    <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Menjalankan uji baru…
                    </span>
                  ) : stale ? (
                    <span className="text-sm text-warn">Setting berubah sejak uji terakhir. Klik Jalankan lagi.</span>
                  ) : null}
                </div>
                <div ref={chartBoxRef}>
                  <StudioChart
                    result={result}
                    focus={focus}
                    storageKey={drawingsStorageKey(session?.user?.id, result.symbol, result.timeframe)}
                  />
                </div>
                <RunResults result={result} selectedTrade={selectedTrade} onSelectTrade={onSelectTrade} />
              </div>
            ) : run.isPending ? (
              <div className="space-y-4" aria-busy="true" aria-live="polite">
                <span className="sr-only">Menjalankan uji cepat…</span>
                <Skeleton className="h-[460px] w-full rounded-2xl" />
                <Skeleton className="h-28 w-full rounded-3xl" />
              </div>
            ) : (
              <EmptyState
                icon={<CandlestickChart aria-hidden="true" />}
                title="Belum ada hasil"
                description="Pilih koin, timeframe dan preset (atau racik sendiri di panel Racik strategi), lalu klik Jalankan. Hasil muncul dalam beberapa detik."
              />
            )}
          </div>

          <Panel title="Racik strategi" icon={SlidersHorizontal} tone="lab" description="Pilih preset lalu ubah sesukamu." className="h-fit">
            <StrategyBuilder catalog={catalog} value={builder} onChange={setBuilder} errors={errors} />
            <Button size="lg" onClick={onRun} disabled={run.isPending} className="mt-5 w-full gap-2">
              {run.isPending ? <Loader2 className="animate-spin" /> : <Play />}
              Jalankan
            </Button>
          </Panel>
        </div>
      </TabsContent>

      <TabsContent value="scan" className="mt-0">
        <ScanTab
          universe={universe}
          onUniverse={setUniverse}
          timeframe={timeframe}
          timeframes={catalog.timeframes}
          onTimeframe={setTimeframe}
          strategyLabel={strategyLabel}
          onStart={onStartScan}
          starting={createScan.isPending}
          startError={scanError}
          activeScanId={activeScanId}
          onPickScan={setActiveScanId}
          onOpen={openFromScan}
        />
      </TabsContent>
    </Tabs>
  )
}

/** Studio strategi: loads the catalog, then the Chart / Scan koin workspace. */
export function StudioView() {
  const catalogQ = useStudioCatalog()
  if (catalogQ.isPending) {
    return (
      <div className="space-y-4" aria-busy="true">
        <span className="sr-only">Memuat katalog strategi…</span>
        <Skeleton className="h-12 w-64 rounded-full" />
        <Skeleton className="h-28 w-full rounded-3xl" />
        <Skeleton className="h-[460px] w-full rounded-3xl" />
      </div>
    )
  }
  if (catalogQ.error || !catalogQ.data) {
    const m = studioErrorMessage(catalogQ.error)
    return <ErrorState title={`Katalog strategi gagal dimuat · ${m.title}`} message={m.message} onRetry={() => catalogQ.refetch()} />
  }
  return <StudioWorkspace catalog={catalogQ.data} />
}
