'use client'

import { useEffect, useState, useCallback, useMemo, useRef } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useTheme } from 'next-themes'
import { TrendingUp, TrendingDown, RefreshCw, WifiOff, X, FlaskConical, Star, TriangleAlert, Loader2 } from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  TradingChart,
  fetchChartKlines,
  KLINE_SOURCE_LABEL,
  type Kline,
  type KlineSource,
} from './TradingChart'
import { StrategyOverlayPanel } from './StrategyOverlayPanel'
import { IndicatorList, IndicatorMenu } from './IndicatorMenu'
import { ChartSidePanel } from './ChartSidePanel'
import { useStoredState } from './useStoredState'
import { CoinPicker } from '@/components/studio/CoinPicker'
import { RunResults } from '@/components/studio/RunResults'
import { ScanTab } from '@/components/studio/ScanTab'
import { StrategyTab, tfShort } from '@/components/studio/StrategyTab'
import { useStrategyWorkspace } from '@/components/studio/useStrategyWorkspace'
import { StatusPill } from '@/components/ui/status-pill'
import { ErrorState } from '@/components/shell/states'
import { notify } from '@/lib/utils/toast'
import { mergeOverlays, runMarkers } from '@/lib/studio/overlays'
import type { StudioScan, StudioScanRow, StudioTrade } from '@/lib/api/types/studio'
import { useDebounced } from '@/components/lab/builder/useDebounced'
import { PaperTradePanel, EMPTY_DRAFT, type PaperDraft } from './PaperTradePanel'
import { formatCount, formatPct, formatPrice } from '@/lib/utils/format'
import { CoinAvatar } from '@/components/ui/coin-avatar'
import { cn } from '@/lib/utils/cn'
import { api } from '@/lib/api/client'
import { sameId } from '@/lib/api/types/lab'
import { useLabMe, useLabRun, useLabRunTrades } from '@/lib/queries/lab'
import { useLabWatches, useLabWatchState } from '@/lib/queries/lab-live'
import { overlayColors, positionLines, tradesToMarkers, type OverlayPriceLine } from '@/lib/lab/overlay'
import { getChartTheme } from '@/lib/chart-theme'
import { openPaperPositions } from '@/lib/lab/paper'
import { useJournal, usePaperAccounts } from '@/lib/queries/paper'
import { useSession } from '@/lib/utils/use-session'
import { useStudioCatalog, useStudioOverlays, useStudioUniverse } from '@/lib/queries/studio'
import { studioErrorMessage } from '@/lib/studio/errors'
import { drawingsStorageKey } from '@/lib/chart/drawings/model'
import { favoritesStorageKey, loadFavorites, saveFavorites, toggleFavorite } from '@/lib/chart/favorites'
import {
  indicatorBlocks,
  indicatorRequestBlocks,
  indicatorsStorageKey,
  loadIndicators,
  newIndicator,
  overlaysRequest,
  reconcileIndicators,
  saveIndicators,
  supportsIndicators,
} from '@/lib/chart/indicators'
import { change24h, pctChange, previousClose } from '@/lib/chart/candles'
import {
  CHART_TFS,
  DEFAULT_SYMBOL,
  DEFAULT_TF,
  TF_LABEL,
  TF_SECONDS,
  chartSearch,
  parseChartTab,
  parseSymbol,
  parseTf,
  tfLong,
  type ChartTab,
} from '@/lib/chart/params'

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------


/** Candles loaded per chart (Binance allows up to 1500 per request). */
const CHART_BARS = 1000

const INTERVALS: { value: string; label: string; long: string }[] = CHART_TFS.map((tf) => ({
  value: tf,
  label: TF_LABEL[tf].short,
  long: TF_LABEL[tf].long,
}))

// ---------------------------------------------------------------------------
// Segment button
// ---------------------------------------------------------------------------

/**
 * Scrolling chip row. On phones the right edge fades out, so a chip cut by the screen
 * reads as "geser untuk lainnya" instead of a broken row (audit K9). The extra right
 * padding keeps the last chip clear of the fade once scrolled to the end.
 */
function ChipRow({ label, active, children }: { label: string; active: string; children: React.ReactNode }) {
  const row = useRef<HTMLDivElement>(null)
  // The chosen chip ("4h") must not sit under the fade: scroll the row (not the page), only as far as needed.
  useEffect(() => {
    const el = row.current
    const on = el?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!el || !on) return
    const hiddenRight = on.offsetLeft + on.offsetWidth + 32 - (el.scrollLeft + el.clientWidth)
    if (hiddenRight > 0) el.scrollLeft += hiddenRight
    else if (on.offsetLeft < el.scrollLeft) el.scrollLeft = on.offsetLeft - 4
  }, [active])
  return (
    <div className="flex max-w-full overflow-hidden rounded-full border bg-muted/40">
      <div
        ref={row}
        role="group"
        aria-label={label}
        className="relative flex min-w-0 items-center gap-1 overflow-x-auto p-1 max-sm:gap-0.5 max-sm:pr-7 max-sm:[mask-image:linear-gradient(to_right,#000_calc(100%-2rem),transparent)]"
      >
        {children}
      </div>
    </div>
  )
}

function SegBtn({
  active,
  onClick,
  disabled,
  label,
  children,
}: {
  active: boolean
  onClick: () => void
  disabled?: boolean
  /** Full name for screen readers, e.g. "4 jam". */
  label?: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      aria-label={label}
      className={cn(
        'h-10 shrink-0 rounded-full px-4 text-[15px] max-sm:px-2.5 font-semibold transition-colors duration-150 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        active
          ? 'pill-on'
          : 'text-muted-foreground hover:text-foreground',
      )}
    >
      {children}
    </button>
  )
}

// ---------------------------------------------------------------------------
// Price ticker strip
// ---------------------------------------------------------------------------

function ChangeChip({ value, label, title }: { value: number | null; label: string; title: string }) {
  if (value === null) return null
  // Judge the number that is shown: −0.004% reads "0.00%", so it is neither up nor down.
  const shown = Number(value.toFixed(2))
  const up = shown > 0
  const down = shown < 0
  return (
    <span className="inline-flex items-baseline gap-1 whitespace-nowrap" title={title}>
      <span
        className={cn(
          'inline-flex items-center gap-1 num text-[17px] font-semibold',
          up ? 'text-bullish' : down ? 'text-bearish' : 'text-muted-foreground',
        )}
      >
        {up ? <TrendingUp className="h-4 w-4" aria-hidden="true" /> : down ? <TrendingDown className="h-4 w-4" aria-hidden="true" /> : null}
        {formatPct(value, { digits: 2, signed: true })}
      </span>
      <span className="text-[13px] text-muted-foreground">{label}</span>
    </span>
  )
}

function PriceTicker({
  lastCandle,
  vsPrev,
  vs24h,
  tfText,
}: {
  lastCandle: Kline | null
  vsPrev: number | null
  vs24h: number | null
  tfText: string
}) {
  if (!lastCandle) return <Skeleton className="h-8 w-48" />

  return (
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <span className="num text-[34px] font-bold leading-none tracking-tight">
        {formatPrice(lastCandle.close)}
      </span>
      <ChangeChip
        value={vsPrev}
        label={`vs candle ${tfText} sebelumnya`}
        title="Harga sekarang dibanding harga tutup candle sebelumnya"
      />
      <ChangeChip value={vs24h} label="24 jam" title="Harga sekarang dibanding harga tutup candle sekitar 24 jam lalu" />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

interface LoadResult {
  key: string
  klines: Kline[]
  source: KlineSource | null
  error: string | null
}

export function ChartContainer() {
  const search = useSearchParams()
  const watchId = search.get('watch')
  const runId = watchId ? null : search.get('run')

  const session = useSession()
  const { data: labMe } = useLabMe(Boolean(session?.accessToken))
  const isAdmin = labMe?.is_admin === true

  // Strategy overlay sources (admin only; backend enforces it too)
  const watchesQ = useLabWatches(isAdmin)
  const watchStateQ = useLabWatchState(isAdmin ? watchId : null)
  const runQ = useLabRun(isAdmin ? runId : null)
  const runTradesQ = useLabRunTrades(runId ?? '', isAdmin && Boolean(runId) && runQ.data?.status === 'done')

  const watch = watchId ? watchesQ.data?.find((w) => sameId(w.id, watchId)) ?? null : null
  const runData = runQ.data
  const overlay = useMemo(
    () =>
      watch
        ? { kind: 'watch' as const, symbol: watch.symbol, timeframe: watch.timeframe }
        : runData
          ? { kind: 'run' as const, symbol: runData.symbol, timeframe: runData.timeframe }
          : null,
    [watch, runData],
  )

  // The URL is the state: ?symbol=SOLUSDT (or SOL) and ?tf=4h, both validated. Default BTC 4h,
  // the timeframe the team's strategies run on. A strategy overlay (?watch / ?run) wins.
  const symbolParam = search.get('symbol')
  const tfParam = search.get('tf')
  const pickedSymbol = useMemo(() => parseSymbol(symbolParam) ?? DEFAULT_SYMBOL, [symbolParam])
  const pickedInterval = useMemo<string>(() => parseTf(tfParam) ?? DEFAULT_TF, [tfParam])
  const symbol = overlay?.symbol ?? pickedSymbol
  const interval = overlay?.timeframe ?? pickedInterval

  // Native history updates keep useSearchParams in sync without a navigation (Next.js docs:
  // "Native History API"), so the chart does not remount when you switch coin or timeframe.
  const query = search.toString()
  const setParam = useCallback(
    (patch: Record<string, string | null>) => {
      window.history.replaceState(null, '', `${window.location.pathname}${chartSearch(query, patch)}`)
    },
    [query],
  )
  const pickSymbol = (v: string) => setParam({ symbol: v })
  const pickInterval = (v: string) => setParam({ tf: v })

  const [reloadKey, setReloadKey] = useState(0)
  const loadKey = `${symbol}|${interval}|${reloadKey}`
  const [result, setResult] = useState<LoadResult | null>(null)
  const [tick, setTick] = useState<{ key: string; candle: Kline } | null>(null)

  // Lab proxy fallback is only attempted for admins; read through a ref so a
  // late admin check does not trigger a reload.
  const adminRef = useRef(isAdmin)
  useEffect(() => {
    adminRef.current = isAdmin
  }, [isAdmin])

  const handleReload = useCallback(() => {
    setReloadKey((k) => k + 1)
  }, [])

  // Load historical klines (perp first, labelled fallbacks)
  useEffect(() => {
    let cancelled = false
    const [sym, tf] = loadKey.split('|')
    const labFallback = adminRef.current
      ? () =>
          api.getLabKlines(sym, tf, 500).then((rows) =>
            rows.map((r) => ({ time: Math.floor(Date.parse(r.t) / 1000), open: r.o, high: r.h, low: r.l, close: r.c })),
          )
      : undefined

    fetchChartKlines(sym, tf, CHART_BARS, labFallback)
      .then(({ klines, source }) => {
        if (!cancelled) setResult({ key: loadKey, klines, source, error: null })
      })
      .catch((err) => {
        if (!cancelled)
          setResult({ key: loadKey, klines: [], source: null, error: err instanceof Error ? err.message : 'Gagal memuat data chart' })
      })

    return () => {
      cancelled = true
    }
  }, [loadKey])

  const isLoading = result?.key !== loadKey
  const klines = useMemo(() => (!isLoading && result ? result.klines : []), [isLoading, result])
  const error = !isLoading ? (result?.error ?? null) : null
  const source = !isLoading ? (result?.source ?? null) : null

  const handleTick = useCallback(
    (candle: Kline) => setTick({ key: loadKey, candle }),
    [loadKey],
  )

  const wsLive = tick?.key === loadKey
  const lastCandle = wsLive ? tick.candle : (klines[klines.length - 1] ?? null)
  const tfStep = TF_SECONDS[parseTf(interval) ?? DEFAULT_TF]
  const vsPrev = lastCandle ? pctChange(previousClose(klines, lastCandle.time), lastCandle.close) : null
  const vs24h = interval === '1d' ? null : change24h(klines, lastCandle, tfStep)

  // ── Overlay data ─────────────────────────────────────────────────────────
  const { resolvedTheme } = useTheme()
  const marks = useMemo(() => overlayColors(getChartTheme(resolvedTheme !== 'light')), [resolvedTheme])
  const barTimes = useMemo(() => klines.map((k) => k.time), [klines])
  const overlayTrades = useMemo(
    () => (watchId ? (watchStateQ.data?.recent_trades ?? []) : runId ? (runTradesQ.data ?? []) : []),
    [watchId, runId, watchStateQ.data, runTradesQ.data],
  )
  const { markers, dropped } = useMemo(() => {
    const base = tradesToMarkers(overlayTrades, barTimes, marks)
    // Open strategy position: add its entry marker too.
    const pos = watchId ? watchStateQ.data?.position : null
    if (pos) {
      const extra = tradesToMarkers([{ ...pos, exit_time: null, exit_price: null, exit_reason: null }], barTimes, marks)
      return { markers: [...base.markers, ...extra.markers].sort((a, b) => a.time - b.time), dropped: base.dropped + extra.dropped }
    }
    return base
  }, [overlayTrades, barTimes, watchId, watchStateQ.data?.position, marks])

  // ── Paper trading (PAPER ONLY) ───────────────────────────────────────────
  const paperAccountsQ = usePaperAccounts(isAdmin)
  const [pickedAccountId, setAccountId] = useState<string | null>(null)
  const paperAccounts = paperAccountsQ.data ?? []
  const paperAccount = paperAccounts.find((a) => sameId(a.id, pickedAccountId)) ?? paperAccounts[0] ?? null
  const needJournal = Boolean(paperAccount) && !Array.isArray(paperAccount?.open_positions)
  const openJournalQ = useJournal(
    { account_id: paperAccount?.id, symbol },
    { enabled: isAdmin && needJournal, poll: 15_000 },
  )
  const paperPositions = useMemo(
    () => openPaperPositions(paperAccount, openJournalQ.data, symbol),
    [paperAccount, openJournalQ.data, symbol],
  )
  // Draft is tied to a symbol so an SL typed for BTC never carries over to ETH.
  const [draftState, setDraftState] = useState<{ symbol: string; draft: PaperDraft }>({ symbol, draft: EMPTY_DRAFT })
  const draft = draftState.symbol === symbol ? draftState.draft : EMPTY_DRAFT

  const priceLines: OverlayPriceLine[] = useMemo(() => {
    const lines: OverlayPriceLine[] = watchId ? positionLines('watch', watchStateQ.data?.position, 'Simulasi ', marks) : []
    for (const pos of paperPositions) lines.push(...positionLines(`paper-${pos.id}`, pos, 'PAPER ', marks))
    const sl = Number(draft.sl)
    const tp = Number(draft.tp)
    if (draft.sl.trim() && Number.isFinite(sl) && sl > 0)
      lines.push({ id: 'draft-sl', price: sl, color: marks.paper, title: 'Draft SL', dashed: true })
    if (draft.tp.trim() && Number.isFinite(tp) && tp > 0)
      lines.push({ id: 'draft-tp', price: tp, color: marks.paper, title: 'Draft TP', dashed: true })
    return lines
  }, [watchId, watchStateQ.data?.position, paperPositions, draft.sl, draft.tp, marks])

  // ── Symbol search + favourites (per user, localStorage) ──────────────────
  const userId = session?.user?.id
  const universeQ = useStudioUniverse(200)
  const [favorites, setFavorites] = useStoredState(favoritesStorageKey(userId), loadFavorites, saveFavorites)
  const isFavorite = favorites.includes(symbol)
  const pillSymbols = isFavorite ? favorites : [...favorites, symbol]

  // ── Indicators (Studio blocks, per user, localStorage) ──────────────────
  const catalogQ = useStudioCatalog()
  const [storedIndicators, setIndicators] = useStoredState(indicatorsStorageKey(userId), loadIndicators, saveIndicators)
  const indicatorList = useMemo(
    () => (catalogQ.data ? reconcileIndicators(storedIndicators, catalogQ.data) : storedIndicators),
    [storedIndicators, catalogQ.data],
  )
  const tfSupported = supportsIndicators(interval)
  const { errors: indicatorErrors } = useMemo(
    () => (catalogQ.data ? indicatorRequestBlocks(indicatorList, catalogQ.data, interval) : { errors: {} }),
    [indicatorList, catalogQ.data, interval],
  )
  // Parameter typing is debounced: one request when the value settles, not one per key.
  const settledIndicators = useDebounced(indicatorList, 500)
  const overlaysReq = useMemo(() => {
    if (!catalogQ.data || !tfSupported || isLoading || error || klines.length === 0) return null
    const { blocks } = indicatorRequestBlocks(settledIndicators, catalogQ.data, interval)
    return blocks.length > 0 ? overlaysRequest(symbol, interval, klines.length, blocks) : null
  }, [catalogQ.data, tfSupported, isLoading, error, klines.length, settledIndicators, symbol, interval])
  const overlaysQ = useStudioOverlays(overlaysReq)
  const overlayData =
    overlaysReq && overlaysQ.data && overlaysQ.data.symbol === symbol && overlaysQ.data.timeframe === interval ? overlaysQ.data : null
  const indicatorOverlays = useMemo(
    () => (overlayData ? { lines: overlayData.overlays.lines, boxes: overlayData.overlays.boxes } : null),
    [overlayData],
  )
  const indicatorNote = !overlaysReq
    ? null
    : overlaysQ.isError
      ? `Indikator: ${studioErrorMessage(overlaysQ.error).message}`
      : overlaysQ.isFetching && !overlayData
        ? 'Memuat indikator…'
        : null

  const intervalOptions = INTERVALS.some((i) => i.value === interval)
    ? INTERVALS
    : [...INTERVALS, { value: interval, label: interval, long: tfLong(interval) }]
  const overlayLocked = Boolean(overlay)

  // ── Side panel tab (?tab=) ───────────────────────────────────────────────
  const tab = parseChartTab(search.get('tab'), { isAdmin, simulation: Boolean(watchId || runId) })
  const setTab = (t: ChartTab) => setParam({ tab: t })

  // ── Quick strategy run (Strategi / Cari koin tabs; was Studio strategi) ──
  const catalog = catalogQ.data
  const ws = useStrategyWorkspace(catalog)
  const chartBoxRef = useRef<HTMLDivElement>(null)
  // A run belongs to the coin + timeframe it was run on; elsewhere the chart is a plain market chart.
  const activeRun = ws.result && ws.lastRun?.symbol === symbol && ws.lastRun.timeframe === interval ? ws.result : null
  const runOverlay = useMemo(
    () => (activeRun ? { lines: activeRun.overlays.lines, boxes: activeRun.overlays.boxes } : null),
    [activeRun],
  )
  const chartOverlays = useMemo(
    () => mergeOverlays(tfSupported ? indicatorOverlays : null, runOverlay),
    [tfSupported, indicatorOverlays, runOverlay],
  )
  const runMarks = useMemo(
    () =>
      activeRun
        ? runMarkers(activeRun.overlays.markers, barTimes, { up: marks.long, down: marks.short, muted: marks.exitFlat })
        : null,
    [activeRun, barTimes, marks],
  )
  const chartMarkers = useMemo(
    () => (runMarks && runMarks.markers.length > 0 ? [...markers, ...runMarks.markers].sort((a, b) => a.time - b.time) : markers),
    [markers, runMarks],
  )
  const runStale = Boolean(activeRun && ws.lastRun && ws.lastRun.fp !== ws.fp)

  const onSelectTrade = (t: StudioTrade) => {
    ws.selectTrade(t)
    if (barTimes.length > 0 && t.entry_t < barTimes[0]) {
      notify.info(`Trade ini lebih lama dari ${formatCount(barTimes.length)} candle yang tampil di chart. Detailnya tetap ada di daftar trade.`)
      return
    }
    chartBoxRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
  }

  const openFromScan = (row: StudioScanRow, scan: StudioScan) => {
    ws.openFromScan(row, scan)
    setParam({ symbol: row.symbol, tf: scan.timeframe, tab: 'strategi' })
    chartBoxRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }

  const startScan = () => {
    if (!ws.startScan(interval)) setTab('strategi')
  }

  const catalogPane = (body: React.ReactNode) =>
    catalog ? (
      body
    ) : catalogQ.isError ? (
      <ErrorState
        title={`Katalog strategi gagal dimuat · ${studioErrorMessage(catalogQ.error).title}`}
        message={studioErrorMessage(catalogQ.error).message}
        onRetry={() => catalogQ.refetch()}
        compact
      />
    ) : (
      <div className="space-y-3" aria-busy="true">
        <span className="sr-only">Memuat katalog strategi…</span>
        <Skeleton className="h-11 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    )

  return (
    <div className="flex flex-col gap-4">
      {overlay && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-lab/30 bg-lab/10 px-4 py-2 text-[14px] text-lab">
          <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <Badge variant="lab" size="xs" className="gap-1">
              <FlaskConical aria-hidden="true" /> PAPER
            </Badge>
            <span>
              Simulasi strategi di chart:{' '}
              <span className="font-mono font-bold">
                {overlay.kind === 'watch' ? `pantauan ${watchId}` : `uji ${runId}`} · {overlay.symbol} {tfLong(overlay.timeframe)}
              </span>
              . Koin dan timeframe mengikuti strategi ini. Bukan posisi bot live.
            </span>
          </span>
          <Link href="/chart" className="inline-flex items-center gap-1 font-semibold hover:underline">
            <X className="h-3.5 w-3.5" aria-hidden="true" /> Tutup simulasi
          </Link>
        </div>
      )}
      {(watchId || runId) && !overlay && isAdmin && (watchesQ.isError || runQ.isError || (watchId && watchesQ.isSuccess)) && (
        <div role="alert" className="rounded-lg border border-warn/30 bg-warn/10 px-4 py-2 text-[14px] text-warn">
          {watchId ? `Pantauan ${watchId} tidak ditemukan.` : `Uji ${runId} tidak bisa dimuat.`}{' '}
          <Link href="/chart" className="underline">Kembali ke chart biasa</Link>
        </div>
      )}

      {/* Toolbar (TradingView-style): symbol search, favourite star, timeframe, indicators */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1 sm:w-64 sm:flex-none">
            {overlayLocked ? (
              <p className="flex h-10 items-center gap-2 rounded-full border bg-muted/40 px-4 text-[15px] font-semibold">
                <CoinAvatar symbol={symbol} size="sm" />
                {symbol}
              </p>
            ) : (
              <CoinPicker
                compact
                value={symbol}
                onChange={(v) => pickSymbol(v)}
                universe={universeQ.data?.symbols ?? []}
                loading={universeQ.isPending}
                failed={universeQ.isError}
              />
            )}
          </div>
          <button
            type="button"
            onClick={() => setFavorites((list) => toggleFavorite(list, symbol))}
            aria-pressed={isFavorite}
            aria-label={isFavorite ? `Hapus ${symbol} dari favorit` : `Tambah ${symbol} ke favorit`}
            title={isFavorite ? 'Hapus dari favorit' : 'Tambah ke favorit'}
            className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full border bg-muted/40 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Star className={cn('h-4 w-4', isFavorite && 'fill-warn-fill text-warn-fill')} aria-hidden="true" />
          </button>

          <ChipRow label="Pilih timeframe" active={interval}>
            {intervalOptions.map(i => (
              <SegBtn
                key={i.value}
                active={interval === i.value}
                disabled={overlayLocked}
                label={i.long}
                onClick={() => pickInterval(i.value)}
              >
                {i.label}
              </SegBtn>
            ))}
          </ChipRow>

          <IndicatorMenu
            blocks={indicatorBlocks(catalogQ.data)}
            indicators={indicatorList}
            errors={indicatorErrors}
            onAdd={(b) => setIndicators((list) => [...list, newIndicator(b)])}
            onChange={(next) => setIndicators((list) => list.map((x) => (x.key === next.key ? next : x)))}
            onRemove={(key) => setIndicators((list) => list.filter((x) => x.key !== key))}
            supported={tfSupported}
            loading={overlaysQ.isFetching}
            catalogFailed={catalogQ.isError}
          />

        </div>

        {/* Favourites: the short coin row (star a coin to add it) */}
        <ChipRow label="Koin favorit" active={symbol}>
          {pillSymbols.map(sym => (
            <SegBtn
              key={sym}
              active={symbol === sym}
              disabled={overlayLocked}
              onClick={() => pickSymbol(sym)}
            >
              {sym.replace(/USDT$/, '')}
            </SegBtn>
          ))}
        </ChipRow>
      </div>

      {/* RISET pill + warning: only while a quick strategy run is on the chart. */}
      {activeRun && (
        <div role="note" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-3xl border border-warn/40 bg-warn/10 px-5 py-3 text-base">
          <StatusPill kind="riset" label="RISET · uji cepat" />
          <p className="flex min-w-0 items-start gap-2">
            <TriangleAlert className="mt-1 h-4 w-4 shrink-0 text-warn" aria-hidden="true" />
            <span>
              <span className="font-semibold">Uji cepat, belum divalidasi.</span> Untuk keputusan, uji lagi di Uji strategi.
            </span>
          </p>
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]">
        {/* Chart card */}
        <div ref={chartBoxRef} className="min-w-0 scroll-mt-24 lg:col-start-1 lg:row-start-1">
          <Card className="overflow-hidden rounded-3xl">
            {/* Card header — price + status */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
              <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
                <div className="space-y-2">
                  <p className="flex items-center gap-2 text-[17px] font-bold">
                    <CoinAvatar symbol={symbol} size="sm" />
                    {symbol.replace(/USDT$/, '')}
                    {source && (
                      <span
                        className={cn(
                          'ml-1 rounded-full px-2.5 py-0.5 text-[13px] font-medium',
                          source === 'spot' ? 'bg-warn/15 text-warn' : 'bg-muted text-muted-foreground',
                        )}
                      >
                        {KLINE_SOURCE_LABEL[source]}
                      </span>
                    )}
                  </p>
                  <PriceTicker
                    lastCandle={lastCandle}
                    vsPrev={vsPrev}
                    vs24h={vs24h}
                    tfText={tfLong(interval)}
                  />
                </div>
                {lastCandle && (
                  <div className="hidden sm:flex items-center gap-5 text-[15px] text-muted-foreground num">
                    <span>O <span className="text-foreground">{formatPrice(lastCandle.open)}</span></span>
                    <span>H <span className="text-bullish">{formatPrice(lastCandle.high)}</span></span>
                    <span>L <span className="text-bearish">{formatPrice(lastCandle.low)}</span></span>
                    <span>C <span className="text-foreground">{formatPrice(lastCandle.close)}</span></span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                {/* Feed state: "Tersambung" only once a websocket tick has actually arrived.
                    Not called "Live": LIVE in this app means real money. */}
                <Badge
                  variant="outline"
                  className={cn(
                    'gap-1.5 text-[13px] px-2 py-0.5',
                    wsLive
                      ? 'border-info/30 bg-info/10 text-info'
                      : 'text-muted-foreground',
                  )}
                >
                  {wsLive
                    ? <><span className="h-1.5 w-1.5 rounded-full bg-info animate-pulse" aria-hidden="true" />Tersambung</>
                    : <><WifiOff className="h-3 w-3" aria-hidden="true" />{isLoading ? 'Memuat' : 'Menunggu data'}</>
                  }
                </Badge>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleReload}
                  disabled={isLoading}
                  className="h-7 gap-1.5 text-[14px] text-muted-foreground hover:text-foreground"
                  aria-label="Muat ulang data chart"
                >
                  <RefreshCw className={cn('h-3 w-3', isLoading && 'animate-spin')} aria-hidden="true" />
                </Button>
              </div>
            </div>

            {/* Chart area */}
            <CardContent className="p-0">
              {/* The chart dominates: most of the screen height on desktop, still roomy on phones. */}
              <div className="relative h-[560px] w-full sm:h-[640px] lg:h-[calc(100dvh-15rem)] lg:min-h-[640px]">
                {isLoading && (
                  <div className="absolute inset-0 flex items-center justify-center bg-card z-10">
                    <div className="flex flex-col items-center gap-3">
                      <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
                      <p className="text-sm text-muted-foreground">Memuat chart…</p>
                    </div>
                  </div>
                )}

                {error && (
                  <div className="absolute inset-0 flex items-center justify-center bg-card z-10">
                    <div className="flex flex-col items-center gap-3 text-center px-6">
                      <WifiOff className="h-8 w-8 text-muted-foreground/40" aria-hidden="true" />
                      <p className="text-sm text-muted-foreground">{error}</p>
                      <Button variant="outline" size="sm" onClick={handleReload}>
                        Coba lagi
                      </Button>
                    </div>
                  </div>
                )}

                {!isLoading && !error && klines.length > 0 && source && (
                  <TradingChart
                    symbol={symbol}
                    interval={interval}
                    klines={klines}
                    onTick={handleTick}
                    source={source}
                    markers={chartMarkers}
                    priceLines={priceLines}
                    indicators={chartOverlays}
                    focus={activeRun ? ws.focus : null}
                    indicatorNote={indicatorNote}
                    drawingsKey={drawingsStorageKey(userId, symbol, interval)}
                    className="h-full"
                  />
                )}
              </div>
              <p className="border-t border-border px-4 py-1.5 text-[13px] text-muted-foreground">
                Waktu di chart: WIB (UTC+7). Gambar garis dan indikator tersimpan di browser ini per akun, per koin dan timeframe.
                {runMarks && runMarks.dropped > 0 && ` ${formatCount(runMarks.dropped)} tanda uji ada sebelum candle pertama di chart.`}
              </p>
            </CardContent>
          </Card>
        </div>

        <ChartSidePanel
          tab={tab}
          onTab={setTab}
          showLab={isAdmin}
          className="lg:sticky lg:top-[calc(var(--spacing-topbar)+1rem)] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:max-h-[calc(100dvh-var(--spacing-topbar)-2rem)] lg:overflow-y-auto"
          panes={{
            indikator: (
              <IndicatorList
                blocks={indicatorBlocks(catalogQ.data)}
                indicators={indicatorList}
                errors={indicatorErrors}
                onAdd={(b) => setIndicators((list) => [...list, newIndicator(b)])}
                onChange={(next) => setIndicators((list) => list.map((x) => (x.key === next.key ? next : x)))}
                onRemove={(key) => setIndicators((list) => list.filter((x) => x.key !== key))}
                supported={tfSupported}
                catalogFailed={catalogQ.isError}
              />
            ),
            strategi: catalogPane(
              catalog && (
                <StrategyTab
                  catalog={catalog}
                  ws={ws}
                  symbol={symbol}
                  timeframe={interval}
                  onPickTimeframe={pickInterval}
                  onFindCoins={() => setTab('cari')}
                  onBackToRun={(sym, tf) => setParam({ symbol: sym, tf })}
                />
              ),
            ),
            cari: catalogPane(
              catalog && (
                <ScanTab
                  universe={ws.universe}
                  onUniverse={ws.setUniverse}
                  timeframe={interval}
                  timeframes={catalog.timeframes}
                  onTimeframe={pickInterval}
                  strategyLabel={ws.strategyLabel}
                  onStart={startScan}
                  starting={ws.scanStarting}
                  startError={ws.scanError}
                  activeScanId={ws.activeScanId}
                  onPickScan={ws.setActiveScanId}
                  onOpen={openFromScan}
                />
              ),
            ),
            lab: isAdmin ? (
              <StrategyOverlayPanel
                watchId={watchId}
                runId={runId}
                watches={watchesQ}
                watchState={watchStateQ}
                run={runQ}
                runTrades={runTradesQ}
                lastPrice={lastCandle?.close ?? null}
                priceSource={source}
                markersOffscreen={dropped}
                markerCount={markers.length}
              >
                <PaperTradePanel
                  symbol={symbol}
                  lastPrice={lastCandle?.close ?? null}
                  accounts={paperAccountsQ}
                  account={paperAccount}
                  onAccountChange={setAccountId}
                  positions={paperPositions}
                  positionsLoading={needJournal && openJournalQ.isPending}
                  draft={draft}
                  onDraftChange={(d) => setDraftState({ symbol, draft: d })}
                  watchId={watchId}
                  watch={watch}
                  strategyPosition={watchId ? (watchStateQ.data?.position ?? null) : null}
                />
              </StrategyOverlayPanel>
            ) : null,
          }}
        />

        {/* Quick-run results: only after a run on this coin + timeframe. */}
        {activeRun ? (
          <section aria-label="Hasil uji cepat" className="min-w-0 space-y-4 lg:col-start-1 lg:row-start-2" aria-busy={ws.runPending}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="display text-xl font-bold">
                  Hasil uji cepat · {symbol.replace(/USDT$/, '')} {tfShort(interval)}
                </h2>
                <p className="text-sm text-muted-foreground">{ws.strategyName}</p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {ws.runPending ? (
                  <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Menjalankan uji baru…
                  </span>
                ) : runStale ? (
                  <span className="text-sm text-warn">Setting berubah sejak uji terakhir. Klik Jalankan lagi.</span>
                ) : null}
                <Button variant="outline" size="sm" className="h-11 gap-1.5 lg:h-9" onClick={ws.clearResult}>
                  <X className="h-4 w-4" aria-hidden="true" />
                  Tutup strategi
                </Button>
              </div>
            </div>
            <RunResults result={activeRun} selectedTrade={ws.selectedTrade} onSelectTrade={onSelectTrade} />
          </section>
        ) : ws.runPending ? (
          <div className="min-w-0 space-y-3 lg:col-start-1 lg:row-start-2" aria-busy="true" aria-live="polite">
            <span className="sr-only">Menjalankan uji cepat…</span>
            <Skeleton className="h-24 w-full rounded-3xl" />
            <Skeleton className="h-48 w-full rounded-3xl" />
          </div>
        ) : null}
      </div>
    </div>
  )
}
