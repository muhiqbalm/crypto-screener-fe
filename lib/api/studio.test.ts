import { afterEach, describe, expect, it, vi } from 'vitest'
import { studioApi } from './studio'
import { ApiError, apiErrorDetail } from './errors'

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
  vi.stubGlobal('fetch', fn)
  return fn
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('studioApi', () => {
  it('sends the Bearer JWT to /api/v1/studio/* like the Lab', async () => {
    const fetch = mockFetch(200, { timeframes: [], blocks: [], presets: [] })
    await studioApi.getCatalog()
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toMatch(/\/api\/v1\/studio\/catalog$/)
    expect((init.headers as Record<string, string>).Authorization).toMatch(/^Bearer /)
  })

  it('keeps the Indonesian detail of a 404 (unknown symbol)', async () => {
    mockFetch(404, { detail: 'Simbol FOOUSDT tidak ada.' })
    const err = await studioApi
      .run({ symbol: 'FOOUSDT', timeframe: '4h', strategy: {} as never })
      .catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).kind).toBe('not_found')
    expect(apiErrorDetail(err)).toBe('Simbol FOOUSDT tidak ada.')
  })

  it('keeps the detail of a 429', async () => {
    mockFetch(429, { detail: 'Scan lain masih jalan.' })
    const err = await studioApi.createScan({ timeframe: '4h', universe: 'top50', strategy: {} as never }).catch((e: unknown) => e)
    expect((err as ApiError).status).toBe(429)
    expect(apiErrorDetail(err)).toBe('Scan lain masih jalan.')
  })

  it('keeps the detail of a 5xx (Binance data / time limit)', async () => {
    mockFetch(503, { detail: 'Kuota data Binance sedang penuh.' })
    const err = await studioApi.getUniverse(200).catch((e: unknown) => e)
    expect((err as ApiError).kind).toBe('server')
    expect(apiErrorDetail(err)).toBe('Kuota data Binance sedang penuh.')
  })

  it('posts the chart indicators to /api/v1/studio/overlays', async () => {
    const fetch = mockFetch(200, { symbol: 'ETHUSDT', timeframe: '4h', candles: [], overlays: { lines: [], boxes: [], markers: [] } })
    const body = { symbol: 'ETHUSDT', timeframe: '4h', bars: 1000, blocks: [{ block: 'ema_trend', params: { length: 200 } }] }
    await studioApi.overlays(body)
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toMatch(/\/api\/v1\/studio\/overlays$/)
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual(body)
  })
})
