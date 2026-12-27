import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ApiError } from '@/lib/api/errors'
import { studioApi } from '@/lib/api/studio'
import type { StudioScan } from '@/lib/api/types/studio'
import { CATALOG, runResponse } from '@/lib/studio/__fixtures__/catalog'
import { StudioView } from './StudioView'

const nav = vi.hoisted(() => ({ search: '' }))
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(nav.search) }))

// Canvas charts do not run in jsdom; the chart itself is covered by the pure helpers' tests.
vi.mock('./chart/StudioChart', () => ({
  StudioChart: ({ result }: { result: { symbol: string } }) => <div data-testid="studio-chart">{result.symbol}</div>,
}))
vi.mock('./StudioEquityChart', () => ({ StudioEquityChart: () => <div data-testid="equity" /> }))

function renderView() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <StudioView />
    </QueryClientProvider>,
  )
}

/** Radix tabs switch on mousedown in jsdom. */
function openTab(name: RegExp) {
  const tab = screen.getByRole('tab', { name })
  fireEvent.mouseDown(tab, { button: 0 })
  fireEvent.click(tab)
}

beforeEach(() => {
  vi.spyOn(studioApi, 'getCatalog').mockResolvedValue(CATALOG)
  vi.spyOn(studioApi, 'getUniverse').mockResolvedValue({
    updated_at: 1,
    symbols: [{ symbol: 'ETHUSDT', quote_volume_24h: 8e9, in_bmtm29: true }],
  })
  vi.spyOn(studioApi, 'getScans').mockResolvedValue([])
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('StudioView · Chart', () => {
  it('fills the builder from the first preset and runs it', async () => {
    const run = vi.spyOn(studioApi, 'run').mockResolvedValue(runResponse())
    renderView()
    expect(await screen.findByLabelText('Preset strategi')).toHaveValue('ob_trend')
    expect(screen.getAllByLabelText(/Panjang swing/)[0]).toHaveValue(7)
    fireEvent.click(screen.getAllByRole('button', { name: 'Jalankan' })[0])
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1))
    const body = run.mock.calls[0][0]
    expect(body).toMatchObject({ symbol: 'ETHUSDT', timeframe: '4h', bars: 1000 })
    expect(body.strategy.entry_long).toEqual([{ block: 'order_block', signal: 'bull_retest', params: { swing_len: 7, mitigation: 'close' } }])
    expect(await screen.findByTestId('studio-chart')).toHaveTextContent('ETHUSDT')
    expect(screen.getByRole('link', { name: /Buka di Chart/ })).toHaveAttribute('href', '/chart?symbol=ETHUSDT&tf=4h')
    expect(screen.getByText(/Baru 2 trade/)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Sinyal sekarang' })).toHaveTextContent('Di atas EMA 200')
    expect(screen.getByText('Profit factor')).toBeInTheDocument()
    // Trade list: sortable, and a trade can be picked (scrolls the chart to it).
    expect(screen.getByRole('columnheader', { name: /Masuk/ })).toHaveAttribute('aria-sort', 'descending')
    const pick = screen.getAllByRole('button', { name: /^Lihat trade/ })
    expect(pick).toHaveLength(2)
    fireEvent.click(pick[1])
    expect(pick[1].closest('tr')).toHaveAttribute('aria-selected', 'true')
  })

  it('starts on the coin and timeframe from the URL (opened from Pasar → Chart)', async () => {
    nav.search = 'symbol=sol&tf=1h'
    const run = vi.spyOn(studioApi, 'run').mockResolvedValue(runResponse())
    try {
      renderView()
      await screen.findByLabelText('Preset strategi')
      fireEvent.click(screen.getAllByRole('button', { name: 'Jalankan' })[0])
      await waitFor(() => expect(run).toHaveBeenCalledTimes(1))
      expect(run.mock.calls[0][0]).toMatchObject({ symbol: 'SOLUSDT', timeframe: '1h' })
    } finally {
      nav.search = ''
    }
  })

  it('picking another preset refills the builder', async () => {
    renderView()
    const preset = await screen.findByLabelText('Preset strategi')
    fireEvent.change(preset, { target: { value: 'rsi_rev' } })
    expect(screen.getByLabelText(/Level/)).toHaveValue(25)
    expect(screen.queryByText('Masuk short')).toBeNull()
  })

  it('blocks the run and shows field errors when the form is invalid', async () => {
    const run = vi.spyOn(studioApi, 'run')
    renderView()
    const swing = (await screen.findAllByLabelText(/Panjang swing/))[0]
    fireEvent.change(swing, { target: { value: '1' } })
    fireEvent.click(screen.getAllByRole('button', { name: 'Jalankan' })[0])
    expect(await screen.findByText('Minimal 2.')).toBeInTheDocument()
    expect(run).not.toHaveBeenCalled()
  })

  it('shows the Indonesian API detail on error', async () => {
    vi.spyOn(studioApi, 'run').mockRejectedValue(new ApiError('not_found', 404, { detail: 'Simbol FOOUSDT tidak dikenal.' }))
    renderView()
    fireEvent.click((await screen.findAllByRole('button', { name: 'Jalankan' }))[0])
    expect(await screen.findByText('Simbol FOOUSDT tidak dikenal.')).toBeInTheDocument()
  })
})

describe('StudioView · Scan koin', () => {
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

  it('starts a scan, shows progress + partial results, filters, and opens a row in the chart', async () => {
    const create = vi.spyOn(studioApi, 'createScan').mockResolvedValue({ scan_id: 7, status: 'queued' })
    vi.spyOn(studioApi, 'getScan').mockResolvedValue(running)
    const run = vi.spyOn(studioApi, 'run').mockResolvedValue(runResponse({ symbol: 'SOLUSDT' }))
    renderView()
    await screen.findByLabelText('Preset strategi')
    openTab(/Scan koin/)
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
    expect(await screen.findByTestId('studio-chart')).toHaveTextContent('SOLUSDT')
  })

  it('explains a 429 (another scan still running)', async () => {
    vi.spyOn(studioApi, 'createScan').mockRejectedValue(new ApiError('server', 429))
    renderView()
    await screen.findByLabelText('Preset strategi')
    openTab(/Scan koin/)
    fireEvent.click(await screen.findByRole('button', { name: /Mulai scan/ }))
    expect(await screen.findByText(/Scan lain masih jalan/)).toBeInTheDocument()
  })

  it('stops polling once the scan is done', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      vi.spyOn(studioApi, 'createScan').mockResolvedValue({ scan_id: 7, status: 'queued' })
      const get = vi
        .spyOn(studioApi, 'getScan')
        .mockResolvedValueOnce(running)
        .mockResolvedValue({ ...running, status: 'done', progress: { done: 100, total: 100 } })
      renderView()
      await screen.findByLabelText('Preset strategi')
      openTab(/Scan koin/)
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
