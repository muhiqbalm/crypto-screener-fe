import { describe, expect, it } from 'vitest'
import { ApiError } from '@/lib/api/errors'
import { studioErrorMessage } from './errors'

describe('studioErrorMessage', () => {
  it('shows the Indonesian backend detail for 404 / 422 / 429', () => {
    expect(studioErrorMessage(new ApiError('not_found', 404, { detail: 'Simbol XYZUSDT tidak ada di Binance USD-M.' })).message).toBe(
      'Simbol XYZUSDT tidak ada di Binance USD-M.',
    )
    expect(studioErrorMessage(new ApiError('server', 422, { detail: 'Blok "foo" tidak dikenal.' }))).toEqual({
      title: 'Permintaan ditolak',
      message: 'Blok "foo" tidak dikenal.',
    })
    expect(studioErrorMessage(new ApiError('server', 429, { detail: 'Scan lain masih jalan.' })).message).toBe('Scan lain masih jalan.')
  })

  it('shows the detail of 502 / 503 / 504 too', () => {
    expect(studioErrorMessage(new ApiError('server', 504, { detail: 'Uji lebih dari 15 detik. Kurangi jumlah candle.' }))).toEqual({
      title: 'Terlalu lama',
      message: 'Uji lebih dari 15 detik. Kurangi jumlah candle.',
    })
    expect(studioErrorMessage(new ApiError('server', 502, { detail: 'Data Binance gagal diambil.' })).message).toBe('Data Binance gagal diambil.')
  })

  it('falls back to friendly copy without a detail', () => {
    expect(studioErrorMessage(new ApiError('server', 429), { tooMany: 'Tunggu scan lain.' }).message).toBe('Tunggu scan lain.')
    expect(studioErrorMessage(new ApiError('not_found', 404)).message).toMatch(/tidak ditemukan/)
    expect(studioErrorMessage(new ApiError('network')).message).toMatch(/terhubung/)
  })

  it('never shows technical text', () => {
    const m = studioErrorMessage(new ApiError('server', 422, { detail: 'ValueError: Traceback (most recent call last)' }))
    expect(m.message).not.toMatch(/Traceback/)
  })
})
