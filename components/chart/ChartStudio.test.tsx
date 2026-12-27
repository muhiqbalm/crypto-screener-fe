import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiError } from '@/lib/api/errors'
import { studioApi } from '@/lib/api/studio'
import type { StudioScan } from '@/lib/api/types/studio'
import { CATALOG, STEP, runResponse } from '@/lib/studio/__fixtures__/catalog'
import type { Kline } from './TradingChart'

/**
 * Chart page · Strategi / Cari koin / Lab tabs (Studio strategi merged into
 * Chart, 27 Des 2026): one chart, the quick run's zones and markers on it,
 * results under it.
 */

// URL state: replaceState updates useSearchParams like Next's native history integration.
const nav = vi.hoisted(() => ({ search: '', subs: new Set<() => void>() }))
const role = vi.hoisted(() => ({ admin: false }))
const chartProps = vi.hoisted(() => ({ last: null as null | Record<string, unknown> }))
const klinesMock = vi.hoisted(() => ({ fn: vi.fn() }))

vi.mock('next/navigation', async () => {
  const React = await import('react')
  return {
    useSearchParams: () => {
      const s = React.useSyncExternalStore(
        (cb: () => void) => {
          nav.subs.add(cb)
          return () => nav.subs.delete(cb)
        },
        () => nav.search,
      )
      return React.useMemo(() => new URLSearchParams(s), [s])
    },
    useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  }
})
vi.mock('@/lib/utils/use-session', () => ({ useSession: () => ({ accessToken: 't', user: { id: 'u1' } }) }))
vi.mock('@/lib/queries/lab', () => ({
  useLabMe: () => ({ data: { is_admin: role.admin } }),
  useLabRun: () => ({ data: undefined, isError: false }),
  useLabRunTrades: () => ({ data: undefined }),
}))
vi.mock('@/lib/queries/lab-live', () => ({
  useLabWatches: () => ({ data: undefined, isError: false, isSuccess: false }),
  useLabWatchState: () => ({ data: undefined }),
}))
vi.mock('@/lib/queries/paper', () => ({
  usePaperAccounts: () => ({ data: [] }),
  useJournal: () => ({ data: undefined, isPending: false }),
}))
vi.mock('./StrategyOverlayPanel', () => ({
  StrategyOverlayPanel: ({ children }: { children: React.ReactNode }) => <div data-testid="lab-panel">{children}</div>,
}))
vi.mock('./PaperTradePanel', () => ({
  EMPTY_DRAFT: { sl: '', tp: '' },
  PaperTradePanel: () => <div data-testid="paper-panel" />,
}))
vi.mock('./TradingChart', () => ({
  KLINE_SOURCE_LABEL: { perp: 'Binance Perp (USDⓈ-M)', lab: 'Lab', spot: 'Spot' },
  fetchChartKlines: (...args: unknown[]) => klinesMock.fn(...args),
  TradingChart: (props: Record<string, unknown>) => {
    chartProps.last = props
    return <div data-testid="trading-chart">{String(props.symbol)}</div>
  },
}))
vi.mock('@/components/studio/StudioEquityChart', () => ({ StudioEquityChart: () => <div data-testid="equity" /> }))

import { ChartContainer } from './ChartContainer'

const T0 = 1_735_000_000
// The chart's candles line up with the run's (same 4h bars).
const KLINES: Kline[] = Array.from({ length: 50 }, (_, i) => ({ time: T0 + i * STEP, open: 100, high: 101, low: 99, close: 100 }))

function renderChart() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ChartContainer />
    </QueryClientProvider>,
  )
}

/** Radix tabs switch on mousedown in jsdom. */
function openTab(name: RegExp) {
  const tab = screen.getByRole('tab', { name })
  fireEvent.mouseDown(tab, { button: 0 })
  fireEvent.click(tab)
}

const runButtons = () => screen.getAllByRole('button', { name: /^Jalankan di/ })

beforeEach(() => {
  localStorage.clear()
  nav.search = ''
  role.admin = false
  chartProps.last = null
  klinesMock.fn.mockResolvedValue({ klines: KLINES, source: 'perp' })
  vi.spyOn(studioApi, 'getCatalog').mockResolvedValue(CATALOG)
  vi.spyOn(studioApi, 'getUniverse').mockResolvedValue({
    updated_at: 1,
    symbols: [{ symbol: 'ETHUSDT', quote_volume_24h: 8e9, in_bmtm29: true }],
  })
  vi.spyOn(studioApi, 'getScans').mockResolvedValue([])
  vi.spyOn(window.history, 'replaceState').mockImplementation((_d, _t, url) => {
    nav.search = new URL(String(url), 'http://localhost').search.replace(/^\?/, '')
    nav.subs.forEach((f) => f())
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Chart · panel tabs', () => {
  it('opens on Indikator as a pure market chart; no Lab tab and no RISET label for members', async () => {
    renderChart()
    await screen.findByTestId('trading-chart')
    const tabs = screen.getAllByRole('tab').map((t) => t.textContent)
    expect(tabs).toEqual(['Indikator', 'Strategi', 'Cari koin'])
    expect(screen.getByRole('tab', { name: /Indikator/ })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByText(/RISET/)).toBeNull()
    expect(screen.queryByText(/Uji cepat, belum divalidasi/)).toBeNull()
    expect(screen.queryByRole('region', { name: 'Hasil uji cepat' })).toBeNull()
    expect(screen.queryByRole('link', { name: /Uji strategi di Studio/ })).toBeNull()
  })

  it('keeps the open tab in the URL (?tab=) and ignores ?tab=lab for members', async () => {
    nav.search = 'tab=lab'
    renderChart()
    await screen.findByTestId('trading-chart')
    expect(screen.getByRole('tab', { name: /Indikator/ })).toHaveAttribute('aria-selected', 'true')
    openTab(/Strategi/)
    expect(nav.search).toContain('tab=strategi')
    expect(await screen.findByLabelText('Preset strategi')).toHaveValue('ob_trend')
  })

  it('shows the Lab tab (simulation + paper) to admins', async () => {
    role.admin = true
    nav.search = 'tab=lab'
    renderChart()
    await screen.findByTestId('trading-chart')
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Indikator', 'Strategi', 'Cari koin', 'Lab'])
    expect(screen.getByTestId('lab-panel')).toBeInTheDocument()
    expect(screen.getByTestId('paper-panel')).toBeInTheDocument()
  })
})

describe('Chart · Strategi tab (ex Studio)', () => {
  it('runs the first preset on the chart coin, draws it on the same chart, shows results below, and jumps to a trade', async () => {
    nav.search = 'symbol=ETHUSDT&tab=strategi'
    const run = vi.spyOn(studioApi, 'run').mockResolvedValue(runResponse())
    renderChart()
    expect(await screen.findByLabelText('Preset strategi')).toHaveValue('ob_trend')
    expect(screen.getAllByLabelText(/Panjang swing/)[0]).toHaveValue(7)
    fireEvent.click(runButtons()[0])
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1))
    const body = run.mock.calls[0][0]
    expect(body).toMatchObject({ symbol: 'ETHUSDT', timeframe: '4h', bars: 1000 })
    expect(body.strategy.entry_long).toEqual([{ block: 'order_block', signal: 'bull_retest', params: { swing_len: 7, mitigation: 'close' } }])

    const results = await screen.findByRole('region', { name: 'Hasil uji cepat' })
    // One chart: the run's line, zone and entry marker are drawn on the market chart.
    expect(screen.getAllByTestId('trading-chart')).toHaveLength(1)
    const overlays = chartProps.last?.indicators as { lines: { id: string }[]; boxes: { id: string }[] }
    expect(overlays.lines.map((l) => l.id)).toContain('ema_trend:200')
    expect(overlays.boxes.map((b) => b.id)).toContain('ob:1')
    expect(chartProps.last?.markers).toEqual([expect.objectContaining({ time: T0 + 10 * STEP, shape: 'arrowUp', text: 'Long' })])
    // Research label + warning only now.
    expect(screen.getByText('RISET · uji cepat')).toBeInTheDocument()
    expect(screen.getByText(/Uji cepat, belum divalidasi/)).toBeInTheDocument()

    expect(within(results).getByText(/Baru 2 trade/)).toBeInTheDocument()
    expect(within(results).getByRole('region', { name: 'Sinyal sekarang' })).toHaveTextContent('Di atas EMA 200')
    expect(within(results).getByText('Profit factor')).toBeInTheDocument()
    expect(within(results).getByText('return total')).toBeInTheDocument()
    expect(within(results).getByRole('columnheader', { name: /Masuk/ })).toHaveAttribute('aria-sort', 'descending')
    const pick = within(results).getAllByRole('button', { name: /^Lihat trade/ })
    expect(pick).toHaveLength(2)
    fireEvent.click(pick[1])
    expect(pick[1].closest('tr')).toHaveAttribute('aria-selected', 'true')
    expect(chartProps.last?.focus).toMatchObject({ t: T0 + 10 * STEP, trade: { entry_price: 110 } })

    // Tutup strategi: back to a pure market chart.
    fireEvent.click(screen.getByRole('button', { name: /Tutup strategi/ }))
    expect(screen.queryByRole('region', { name: 'Hasil uji cepat' })).toBeNull()
    expect(screen.queryByText('RISET · uji cepat')).toBeNull()
    expect(chartProps.last?.markers).toEqual([])
  })

  it('runs on the coin and timeframe from the URL (old /studio?symbol=&tf= links redirect here)', async () => {
    nav.search = 'tab=strategi&symbol=sol&tf=1h'
    const run = vi.spyOn(studioApi, 'run').mockResolvedValue(runResponse({ symbol: 'SOLUSDT', timeframe: '1h' }))
    renderChart()
    await screen.findByLabelText('Preset strategi')
    expect(runButtons()[0]).toHaveTextContent('Jalankan di SOL 1h')
    fireEvent.click(runButtons()[0])
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1))
    expect(run.mock.calls[0][0]).toMatchObject({ symbol: 'SOLUSDT', timeframe: '1h' })
  })

  it('hides the run when the chart moves to another coin, and can go back to it', async () => {
    nav.search = 'symbol=ETHUSDT&tab=strategi'
    vi.spyOn(studioApi, 'run').mockResolvedValue(runResponse())
    renderChart()
    await screen.findByLabelText('Preset strategi')
    fireEvent.click(runButtons()[0])
    await screen.findByRole('region', { name: 'Hasil uji cepat' })
    act(() => {
      window.history.replaceState(null, '', '/chart?symbol=SOLUSDT&tab=strategi')
    })
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Hasil uji cepat' })).toBeNull())
    expect(screen.queryByText('RISET · uji cepat')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Kembali ke ETH 4h/ }))
    expect(await screen.findByRole('region', { name: 'Hasil uji cepat' })).toBeInTheDocument()
  })

  it('cannot run on a timeframe the engine does not cover and offers a switch', async () => {
    nav.search = 'tab=strategi&tf=5m'
    renderChart()
    await screen.findByLabelText('Preset strategi')
    expect(runButtons()[0]).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: '4h' }))
    expect(nav.search).toContain('tf=4h')
    expect(runButtons()[0]).toBeEnabled()
  })

  it('picking another preset refills the builder', async () => {
    nav.search = 'tab=strategi'
    renderChart()
    const preset = await screen.findByLabelText('Preset strategi')
    fireEvent.change(preset, { target: { value: 'rsi_rev' } })
    expect(screen.getByLabelText(/Level/)).toHaveValue(25)
    expect(screen.queryByText('Masuk short')).toBeNull()
  })

  it('blocks the run and shows field errors when the form is invalid', async () => {
    nav.search = 'tab=strategi'
    const run = vi.spyOn(studioApi, 'run')
    renderChart()
    const swing = (await screen.findAllByLabelText(/Panjang swing/))[0]
    fireEvent.change(swing, { target: { value: '1' } })
    fireEvent.click(runButtons()[0])
    expect(await screen.findByText('Minimal 2.')).toBeInTheDocument()
    expect(run).not.toHaveBeenCalled()
  })

  it('shows the Indonesian API detail on error', async () => {
    nav.search = 'tab=strategi'
    vi.spyOn(studioApi, 'run').mockRejectedValue(new ApiError('not_found', 404, { detail: 'Simbol FOOUSDT tidak dikenal.' }))
    renderChart()
    await screen.findByLabelText('Preset strategi')
    fireEvent.click(runButtons()[0])
    expect(await screen.findByText('Simbol FOOUSDT tidak dikenal.')).toBeInTheDocument()
  })
})

describe('Chart · Cari koin tab (ex Studio scan)', () => {
  const running: StudioScan = {
    scan_id: 7,
    status: 'running',
    created_at: 1_736_000_000,
    finished_at: null,
    timeframe: '4h',
    universe: 'top100',
    progress: { done: 40, total: 100 },
    results: [
      {
        symbol: 'SOLUSDT',
        quote_volume_24h: 2e9,
        last_price: 190.1,
        signal_now: { side: 'long', t: 1_736_000_000, reasons: ['Harga kembali ke OB bullish'] },
        bars_since_last_signal: 0,
        stats: { trades: 9, win_rate: 55.5, profit_factor: 1.4, total_return_pct: 8, max_drawdown_pct: 5 },
      },
      {
        symbol: 'ADAUSDT',
        quote_volume_24h: 5e8,
        last_price: 0.9,
        signal_now: null,
        bars_since_last_signal: 12,
        stats: { trades: 4, win_rate: 25, profit_factor: 0.6, total_return_pct: -3, max_drawdown_pct: 7 },
      },
    ],
    errors: [{ symbol: 'XYZUSDT', message: 'Data kurang dari 300 bar' }],
  }

  it('starts a scan, shows progress + partial results, filters, and a result loads that coin into the chart on the Strategi tab', async () => {
    nav.search = 'tab=cari'
    const create = vi.spyOn(studioApi, 'createScan').mockResolvedValue({ scan_id: 7, status: 'queued' })
    vi.spyOn(studioApi, 'getScan').mockResolvedValue(running)
    const run = vi.spyOn(studioApi, 'run').mockResolvedValue(runResponse({ symbol: 'SOLUSDT' }))
    renderChart()
    fireEvent.click(await screen.findByRole('button', { name: 'Top 50' }))
    fireEvent.click(screen.getByRole('button', { name: /Mulai scan/ }))
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1))
    expect(create.mock.calls[0][0]).toMatchObject({ timeframe: '4h', universe: 'top50', bars: 1000 })

    const bar = await screen.findByRole('progressbar')
    expect(bar).toHaveAttribute('aria-valuenow', '40')
    expect(screen.getByRole('button', { name: /Batalkan/ })).toBeInTheDocument()
    expect(screen.getByText(/1 koin gagal diproses/)).toBeInTheDocument()
    const table = screen.getByRole('table')
    expect(within(table).getAllByRole('row')).toHaveLength(3)
    fireEvent.click(screen.getByRole('checkbox', { name: /Hanya yang ada sinyal sekarang/ }))
    expect(within(table).getAllByRole('row')).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: 'Buka SOLUSDT di chart' }))
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1))
    expect(run.mock.calls[0][0]).toMatchObject({ symbol: 'SOLUSDT', timeframe: '4h' })
    expect(run.mock.calls[0][0].strategy).toEqual(create.mock.calls[0][0].strategy)
    expect(nav.search).toContain('symbol=SOLUSDT')
    expect(nav.search).toContain('tab=strategi')
    expect(await screen.findByTestId('trading-chart')).toHaveTextContent('SOLUSDT')
    expect(screen.getByRole('tab', { name: /Strategi/ })).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByRole('region', { name: 'Hasil uji cepat' })).toHaveTextContent('SOL')
  })

  it('explains a 429 (another scan still running)', async () => {
    nav.search = 'tab=cari'
    vi.spyOn(studioApi, 'createScan').mockRejectedValue(new ApiError('server', 429))
    renderChart()
    fireEvent.click(await screen.findByRole('button', { name: /Mulai scan/ }))
    expect(await screen.findByText(/Scan lain masih jalan/)).toBeInTheDocument()
  })

  it('stops polling once the scan is done', async () => {
    nav.search = 'tab=cari'
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      vi.spyOn(studioApi, 'createScan').mockResolvedValue({ scan_id: 7, status: 'queued' })
      const get = vi
        .spyOn(studioApi, 'getScan')
        .mockResolvedValueOnce(running)
        .mockResolvedValue({ ...running, status: 'done', progress: { done: 100, total: 100 } })
      renderChart()
      fireEvent.click(await screen.findByRole('button', { name: /Mulai scan/ }))
      await waitFor(() => expect(get).toHaveBeenCalledTimes(1))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3000)
      })
      await waitFor(() => expect(get).toHaveBeenCalledTimes(2))
      expect(await screen.findByText('Selesai')).toBeInTheDocument()
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000)
      })
      expect(get).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })
})
