import { describe, expect, it } from 'vitest'
import {
  canUndo,
  commitHistory,
  createHistory,
  deserializeDrawings,
  drawingsStorageKey,
  loadDrawings,
  MAX_UNDO,
  saveDrawings,
  serializeDrawings,
  undoHistory,
  type Drawing,
} from './model'

const trend: Drawing = { id: 'a', type: 'trend', points: [{ t: 1_735_000_000, p: 100 }, { t: 1_735_014_400, p: 110 }], color: '#38bdf8' }
const hline: Drawing = { id: 'b', type: 'hline', points: [{ t: 1_735_000_000, p: 105.5 }], color: '#f59e0b' }

describe('drawing storage', () => {
  it('uses a versioned key per user + symbol + timeframe', () => {
    expect(drawingsStorageKey('u1', 'ethusdt', '4h')).toBe('bmtm.studio.drawings.v1:u1:ETHUSDT:4h')
    expect(drawingsStorageKey(null, 'SOLUSDT', '1h')).toBe('bmtm.studio.drawings.v1:anon:SOLUSDT:1h')
  })

  it('round-trips through serialize / deserialize', () => {
    expect(deserializeDrawings(serializeDrawings([trend, hline]))).toEqual([trend, hline])
  })

  it('ignores corrupt data, other versions and wrong shapes', () => {
    expect(deserializeDrawings('{not json')).toEqual([])
    expect(deserializeDrawings(null)).toEqual([])
    expect(deserializeDrawings(JSON.stringify({ v: 2, drawings: [trend] }))).toEqual([])
    expect(deserializeDrawings(JSON.stringify([trend]))).toEqual([])
    expect(deserializeDrawings(JSON.stringify({ v: 1, drawings: 'x' }))).toEqual([])
  })

  it('drops single invalid drawings and keeps the valid ones', () => {
    const raw = JSON.stringify({
      v: 1,
      drawings: [
        trend,
        { ...trend, id: 'c', type: 'circle' },
        { ...trend, id: 'd', points: [{ t: 1, p: 1 }] }, // trend needs 2 points
        { ...hline, id: 'e', points: [{ t: 'x', p: 1 }] },
        { ...hline, id: 'f', points: [{ t: 1_735_000_000, p: Number.NaN }] },
        { ...hline, id: 'a' }, // duplicate id
        { ...hline, id: 'g', color: 'javascript:alert(1)' }, // unknown colour → default
      ],
    })
    const out = deserializeDrawings(raw)
    expect(out.map((d) => d.id)).toEqual(['a', 'g'])
    expect(out[1].color).toBe('#38bdf8')
  })

  it('load / save tolerate a missing or throwing storage', () => {
    const mem = new Map<string, string>()
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    }
    saveDrawings(storage, 'k', [trend])
    expect(loadDrawings(storage, 'k')).toEqual([trend])
    saveDrawings(storage, 'k', [])
    expect(mem.has('k')).toBe(false)
    const broken = { getItem: () => { throw new Error('no') }, setItem: () => { throw new Error('quota') }, removeItem: () => {} }
    expect(loadDrawings(broken, 'k')).toEqual([])
    expect(() => saveDrawings(broken, 'k', [trend])).not.toThrow()
    expect(loadDrawings(null, 'k')).toEqual([])
  })
})

describe('undo stack', () => {
  it('commits and undoes in order', () => {
    let h = createHistory()
    expect(canUndo(h)).toBe(false)
    h = commitHistory(h, [trend])
    h = commitHistory(h, [trend, hline])
    h = commitHistory(h, [hline]) // delete
    expect(h.present).toEqual([hline])
    h = undoHistory(h)
    expect(h.present).toEqual([trend, hline])
    h = undoHistory(h)
    expect(h.present).toEqual([trend])
    h = undoHistory(h)
    expect(h.present).toEqual([])
    expect(undoHistory(h)).toBe(h)
  })

  it('ignores no-op commits and caps the stack', () => {
    const h0 = createHistory([trend])
    expect(commitHistory(h0, h0.present)).toBe(h0)
    let h = h0
    for (let i = 0; i < MAX_UNDO + 20; i++) h = commitHistory(h, [{ ...hline, id: `x${i}` }])
    expect(h.past).toHaveLength(MAX_UNDO)
  })
})
