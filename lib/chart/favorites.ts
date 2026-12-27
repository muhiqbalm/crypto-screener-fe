/**
 * Pasar → Chart favourite coins (the short pill row next to the symbol search),
 * pure: per-user localStorage list, versioned and validated.
 */
import { parseSymbol } from './params'

/** The pills /chart always had; the starting favourites for everyone. */
export const DEFAULT_FAVORITES = [
  'BTCUSDT',
  'ETHUSDT',
  'SOLUSDT',
  'ZECUSDT',
  'LINKUSDT',
  'AAVEUSDT',
  'AVAXUSDT',
  'DOGEUSDT',
  'HYPEUSDT',
]
export const MAX_FAVORITES = 20

const STORAGE_PREFIX = 'bmtm.chart.favorites.v1'

/** `bmtm.chart.favorites.v1:<user>` (user = account id, or "anon"). */
export function favoritesStorageKey(userId: string | null | undefined): string {
  return `${STORAGE_PREFIX}:${userId || 'anon'}`
}

/** Stored list, or the defaults when nothing (valid) is stored. An empty saved list stays empty. */
export function parseFavorites(raw: string | null | undefined): string[] {
  if (!raw) return [...DEFAULT_FAVORITES]
  try {
    const data = JSON.parse(raw) as { v?: unknown; symbols?: unknown }
    if (!data || data.v !== 1 || !Array.isArray(data.symbols)) return [...DEFAULT_FAVORITES]
    const out: string[] = []
    for (const s of data.symbols) {
      const sym = typeof s === 'string' ? parseSymbol(s) : null
      if (sym && !out.includes(sym)) out.push(sym)
      if (out.length >= MAX_FAVORITES) break
    }
    return out
  } catch {
    return [...DEFAULT_FAVORITES]
  }
}

export function serializeFavorites(symbols: string[]): string {
  return JSON.stringify({ v: 1, symbols: symbols.slice(0, MAX_FAVORITES) })
}

/** Star on / off: added at the end, removed in place (at most MAX_FAVORITES). */
export function toggleFavorite(list: string[], symbol: string): string[] {
  if (list.includes(symbol)) return list.filter((s) => s !== symbol)
  return [...list, symbol].slice(-MAX_FAVORITES)
}

export function loadFavorites(storage: Storage | null, key: string): string[] {
  try {
    return parseFavorites(storage?.getItem(key))
  } catch {
    return [...DEFAULT_FAVORITES]
  }
}

export function saveFavorites(storage: Storage | null, key: string, symbols: string[]): void {
  try {
    storage?.setItem(key, serializeFavorites(symbols))
  } catch {
    // storage blocked: favourites still work for this visit
  }
}
