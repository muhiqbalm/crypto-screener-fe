import { describe, expect, it } from 'vitest'
import {
  DEFAULT_FAVORITES,
  MAX_FAVORITES,
  favoritesStorageKey,
  parseFavorites,
  serializeFavorites,
  toggleFavorite,
} from './favorites'

describe('chart favourites', () => {
  it('keys per user', () => {
    expect(favoritesStorageKey('u1')).toBe('bmtm.chart.favorites.v1:u1')
    expect(favoritesStorageKey(null)).toBe('bmtm.chart.favorites.v1:anon')
  })

  it('starts from the old pill row', () => {
    expect(parseFavorites(null)).toEqual(DEFAULT_FAVORITES)
    expect(parseFavorites('not json')).toEqual(DEFAULT_FAVORITES)
    expect(parseFavorites(JSON.stringify({ v: 2, symbols: ['BTCUSDT'] }))).toEqual(DEFAULT_FAVORITES)
  })

  it('round-trips, normalises and drops junk', () => {
    expect(parseFavorites(serializeFavorites(['PEPEUSDT', 'ETHUSDT']))).toEqual(['PEPEUSDT', 'ETHUSDT'])
    expect(parseFavorites(JSON.stringify({ v: 1, symbols: ['sol', 'SOLUSDT', 7, '???', 'wif'] }))).toEqual(['SOLUSDT', 'WIFUSDT'])
    expect(parseFavorites(serializeFavorites([]))).toEqual([])
  })

  it('toggles and caps the list', () => {
    expect(toggleFavorite(['BTCUSDT'], 'ETHUSDT')).toEqual(['BTCUSDT', 'ETHUSDT'])
    expect(toggleFavorite(['BTCUSDT', 'ETHUSDT'], 'BTCUSDT')).toEqual(['ETHUSDT'])
    const many = Array.from({ length: MAX_FAVORITES }, (_, i) => `C${i}USDT`)
    const next = toggleFavorite(many, 'NEWUSDT')
    expect(next).toHaveLength(MAX_FAVORITES)
    expect(next[next.length - 1]).toBe('NEWUSDT')
  })
})
