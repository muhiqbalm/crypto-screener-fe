import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { studioApi } from '@/lib/api/studio'
import type { StudioOverlaysResponse } from '@/lib/api/types/studio'
import { CATALOG } from '@/lib/studio/__fixtures__/catalog'
import { serializeIndicators } from '@/lib/chart/indicators'
import type { Kline } from './TradingChart'

const nav = vi.hoisted(() => ({ search: '' }))
const chartProps = vi.hoisted(() => ({ last: null as null | Record<string, unknown> }))
const klinesMock = vi.hoisted(() => ({ fn: vi.fn() }))

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(nav.search) }))
vi.mock('@/lib/utils/use-session', () => ({ useSession: () => ({ accessToken: 't', user: { id: 'u1' } }) }))
vi.mock('@/lib/queries/lab', () => ({
  useLabMe: () => ({ data: { is_admin: false } }),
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
// Canvas chart: replaced by a stub that records its props.
vi.mock('./TradingChart', () => ({
  KLINE_SOURCE_LABEL: { perp: 'Binance Perp (USDⓈ-M)', lab: 'Lab', spot: 'Spot' },
  fetchChartKlines: (...args: unknown[]) => klinesMock.fn(...args),
  TradingChart: (props: Record<string, unknown>) => {
    chartProps.last = props
    return <div data-testid="trading-chart">{String(props.symbol)}</div>
  },
}))

import { ChartContainer } from './ChartContainer'

const KLINES: Kline[] = Array.from({ length: 300 }, (_, i) => ({
  time: 1_735_000_000 + i * 14_400,
  open: 100,
  high: 101,
  low: 99,
  close: 100 + i / 100,
}))

const OVERLAYS: StudioOverlaysResponse = {
  symbol: 'BTCUSDT',
  timeframe: '4h',
  candles: [],
  overlays: {
    lines: [{ id: 'ema_trend:50', label: 'EMA 50', pane: 'price', points: [{ t: KLINES[10].time, v: 100 }] }],
    boxes: [],
    markers: [],
  },
}

function renderChart() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <ChartContainer />
    </QueryClientProvider>,
  )
}

let replace: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  localStorage.clear()
  nav.search = ''
  chartProps.last = null
  klinesMock.fn.mockResolvedValue({ klines: KLINES, source: 'perp' })
  vi.spyOn(studioApi, 'getCatalog').mockResolvedValue(CATALOG)
  vi.spyOn(studioApi, 'getUniverse').mockResolvedValue({
    updated_at: 1,
    symbols: [
      { symbol: 'BTCUSDT', quote_volume_24h: 2e10, in_bmtm29: true },
      { symbol: 'PEPEUSDT', quote_volume_24h: 1e9, in_bmtm29: false },
    ],
  })
  replace = vi.spyOn(window.history, 'replaceState').mockImplementation(() => {})
  // No real websocket in jsdom (the chart stub does not open one anyway).
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('ChartContainer (Pasar → Chart)', () => {
  it('loads 1000 perp candles for any member (no Lab fallback for non-admins) and keeps the old coin pills', async () => {
    renderChart()
    expect(await screen.findByTestId('trading-chart')).toHaveTextContent('BTCUSDT')
    expect(klinesMock.fn).toHaveBeenCalledWith('BTCUSDT', '4h', 1000, undefined)
    const favs = screen.getByRole('group', { name: 'Koin favorit' })
    expect(within(favs).getAllByRole('button').map((b) => b.textContent)).toEqual(
      ['BTC', 'ETH', 'SOL', 'ZEC', 'LINK', 'AAVE', 'AVAX', 'DOGE', 'HYPE'],
    )
    expect(chartProps.last?.drawingsKey).toBe('bmtm.studio.drawings.v1:u1:BTCUSDT:4h')
    expect(screen.getByRole('link', { name: /Uji strategi di Studio/ })).toHaveAttribute('href', '/studio?symbol=BTCUSDT&tf=4h')
  })

  it('symbol search picks any coin into the URL; the star saves favourites per user', async () => {
    nav.search = 'symbol=PEPEUSDT'
    renderChart()
    await screen.findByTestId('trading-chart')
    expect(klinesMock.fn).toHaveBeenCalledWith('PEPEUSDT', '4h', 1000, undefined)
    // Not a favourite yet: shown as an extra pill, star off.
    const favs = screen.getByRole('group', { name: 'Koin favorit' })
    expect(within(favs).getByRole('button', { name: 'PEPE' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Tambah PEPEUSDT ke favorit' }))
    expect(screen.getByRole('button', { name: 'Hapus PEPEUSDT dari favorit' })).toHaveAttribute('aria-pressed', 'true')
    await waitFor(() => expect(JSON.parse(localStorage.getItem('bmtm.chart.favorites.v1:u1') ?? '{}').symbols).toContain('PEPEUSDT'))

    const box = screen.getByRole('combobox', { name: 'Cari koin' })
    fireEvent.change(box, { target: { value: 'wif' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(replace).toHaveBeenLastCalledWith(null, '', expect.stringContaining('symbol=WIFUSDT'))
  })

  it('asks the backend for the saved indicators and passes the drawings to the chart', async () => {
    localStorage.setItem(
      'bmtm.chart.indicators.v1:u1',
      serializeIndicators([{ key: 'a', block: 'ema_trend', params: { length: '50' } }]),
    )
    const overlays = vi.spyOn(studioApi, 'overlays').mockResolvedValue(OVERLAYS)
    renderChart()
    await waitFor(() => expect(overlays).toHaveBeenCalledTimes(1), { timeout: 3000 })
    expect(overlays.mock.calls[0][0]).toEqual({
      symbol: 'BTCUSDT',
      timeframe: '4h',
      bars: 300,
      blocks: [{ block: 'ema_trend', params: { length: 50 } }],
    })
    await waitFor(() => expect((chartProps.last?.indicators as { lines: unknown[] } | null)?.lines).toHaveLength(1))
    expect(screen.getByRole('button', { name: /Indikator/ })).toHaveTextContent('1')
  })

  it('does not request indicators on timeframes the engine does not cover', async () => {
    nav.search = 'tf=5m'
    localStorage.setItem('bmtm.chart.indicators.v1:u1', serializeIndicators([{ key: 'a', block: 'ema_trend', params: { length: '50' } }]))
    const overlays = vi.spyOn(studioApi, 'overlays').mockResolvedValue(OVERLAYS)
    renderChart()
    await screen.findByTestId('trading-chart')
    await act(() => new Promise((r) => setTimeout(r, 700)))
    expect(overlays).not.toHaveBeenCalled()
    expect(chartProps.last?.indicators).toBeNull()
    expect(screen.getByRole('link', { name: /Uji strategi di Studio/ })).toHaveAttribute('href', '/studio?symbol=BTCUSDT')
  })
})
