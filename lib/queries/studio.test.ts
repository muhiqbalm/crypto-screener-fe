import { describe, expect, it } from 'vitest'
import { msUntilNextClose } from './studio'

describe('msUntilNextClose', () => {
  it('waits until the next candle close plus the backend grace', () => {
    const fourH = 14_400_000
    const t = 100 * fourH + 60 * 60_000 // 1 h into a 4 h candle
    expect(msUntilNextClose('4h', t)).toBe(3 * 3_600_000 + 12_000)
  })

  it('never polls faster than every 30 s', () => {
    const t = 50 * 900_000 - 1_000 // 1 s before a 15m close
    expect(msUntilNextClose('15m', t)).toBe(30_000)
  })

  it('does not poll timeframes the engine does not cover', () => {
    expect(msUntilNextClose('5m', 0)).toBe(false)
  })
})
