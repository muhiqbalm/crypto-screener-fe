import { describe, expect, it } from 'vitest'
import { sortTrades, tradeBars } from './trades'
import { runResponse, STEP } from './__fixtures__/catalog'

describe('trade list', () => {
  const trades = runResponse().trades
  it('computes bars held from the timeframe step', () => {
    expect(tradeBars(trades[0], STEP)).toBe(4)
    expect(tradeBars(trades[0], null)).toBeNull()
  })
  it('sorts by result and by time', () => {
    expect(sortTrades(trades, 'pnl_pct', 'desc').map((t) => t.pnl_pct)).toEqual([3.6, -1.7])
    expect(sortTrades(trades, 'entry_t', 'desc')[0].side).toBe('short')
    expect(sortTrades(trades, 'bars', 'asc', STEP).map((t) => t.side)).toEqual(['short', 'long'])
  })
})
