import { describe, expect, it } from 'vitest'
import type { StudioCatalog } from '@/lib/api/types/studio'
import { CATALOG } from '@/lib/studio/__fixtures__/catalog'
import {
  MAX_INDICATORS,
  indicatorBars,
  indicatorBlocks,
  indicatorLabel,
  indicatorRequestBlocks,
  indicatorsStorageKey,
  newIndicator,
  overlaysRequest,
  parseIndicators,
  reconcileIndicators,
  serializeIndicators,
  supportsIndicators,
  type ChartIndicator,
} from './indicators'

const block = (id: string) => CATALOG.blocks.find((b) => b.id === id)!

const WITH_EXTRA: StudioCatalog = {
  ...CATALOG,
  blocks: [
    ...CATALOG.blocks,
    {
      id: 'volume_spike',
      name: 'Lonjakan volume',
      category: 'volume',
      description: 'Volume di atas rata-rata.',
      params: [{ key: 'length', label: 'Panjang', type: 'int', default: 20, min: 5, max: 200, step: 1 }],
      signals: [{ id: 'spike', label: 'Volume melonjak', side: 'any' }],
      roles: ['entry', 'filter'],
      overlay: null,
    },
    {
      id: 'macd',
      name: 'MACD',
      category: 'momentum',
      description: 'MACD.',
      params: [
        { key: 'fast', label: 'EMA cepat', type: 'int', default: 12, min: 2, max: 100, step: 1 },
        { key: 'slow', label: 'EMA lambat', type: 'int', default: 26, min: 3, max: 200, step: 1 },
      ],
      signals: [{ id: 'cross_up', label: 'MACD naik', side: 'long' }],
      roles: ['entry'],
      overlay: 'pane',
    },
    {
      id: 'htf_ema',
      name: 'EMA timeframe besar',
      category: 'tren',
      description: 'EMA dari timeframe lebih besar.',
      params: [
        { key: 'htf', label: 'Timeframe besar', type: 'choice', default: '1d', choices: ['1h', '4h', '1d', '1w'] },
        { key: 'length', label: 'Panjang', type: 'int', default: 50, min: 5, max: 400, step: 1 },
      ],
      signals: [{ id: 'above', label: 'Di atas', side: 'long' }],
      roles: ['filter'],
      overlay: 'price',
    },
  ],
}

describe('chart indicators', () => {
  it('lists only blocks that draw something', () => {
    expect(indicatorBlocks(WITH_EXTRA).map((b) => b.id)).toEqual(['order_block', 'ema_trend', 'rsi', 'macd', 'htf_ema'])
    expect(indicatorBlocks(undefined)).toEqual([])
  })

  it('new indicator takes the catalog defaults as form values', () => {
    const ind = newIndicator(block('rsi'))
    expect(ind.block).toBe('rsi')
    expect(ind.params).toEqual({ length: '14', level: '30', smooth: false })
    expect(newIndicator(block('rsi')).key).not.toBe(ind.key)
  })

  it('stores per user, versioned and validated', () => {
    expect(indicatorsStorageKey('u1')).toBe('bmtm.chart.indicators.v1:u1')
    expect(indicatorsStorageKey(undefined)).toBe('bmtm.chart.indicators.v1:anon')
    const list: ChartIndicator[] = [
      { key: 'a', block: 'ema_trend', params: { length: '50' } },
      { key: 'b', block: 'rsi', params: { length: '14', smooth: true }, hidden: true },
    ]
    expect(parseIndicators(serializeIndicators(list))).toEqual(list)
    expect(parseIndicators('{bad')).toEqual([])
    expect(parseIndicators(JSON.stringify({ v: 9, indicators: list }))).toEqual([])
    const junk = JSON.stringify({ v: 1, indicators: [null, { key: 'x' }, { key: 'y', block: 'rsi', params: { length: 5, n: '3' } }] })
    expect(parseIndicators(junk)).toEqual([{ key: 'y', block: 'rsi', params: { n: '3' } }])
    const many = Array.from({ length: 12 }, (_, i) => ({ key: `k${i}`, block: 'ema_trend', params: {} }))
    expect(parseIndicators(JSON.stringify({ v: 1, indicators: many }))).toHaveLength(MAX_INDICATORS)
  })

  it('reconciles with the catalog (unknown blocks out, new params defaulted)', () => {
    const list: ChartIndicator[] = [
      { key: 'a', block: 'gone', params: {} },
      { key: 'b', block: 'rsi', params: { length: '21' } },
      { key: 'c', block: 'volume_spike', params: {} },
    ]
    expect(reconcileIndicators(list, WITH_EXTRA)).toEqual([{ key: 'b', block: 'rsi', params: { length: '21', level: '30', smooth: false } }])
  })

  it('builds the request, leaving out hidden and invalid indicators', () => {
    const list: ChartIndicator[] = [
      { key: 'a', block: 'ema_trend', params: { length: '50' } },
      { key: 'b', block: 'ema_trend', params: { length: '2' } },
      { key: 'c', block: 'rsi', params: { length: '14', level: '30', smooth: false }, hidden: true },
      { key: 'd', block: 'macd', params: { fast: '30', slow: '20' } },
      { key: 'e', block: 'htf_ema', params: { htf: '4h', length: '50' } },
      { key: 'f', block: 'htf_ema', params: { htf: '1d', length: '50' } },
    ]
    const { blocks, errors } = indicatorRequestBlocks(list, WITH_EXTRA, '4h')
    expect(blocks).toEqual([
      { block: 'ema_trend', params: { length: 50 } },
      { block: 'htf_ema', params: { htf: '1d', length: 50 } },
    ])
    expect(errors.b.length).toMatch(/Minimal 5/)
    expect(errors.d.fast).toMatch(/lebih kecil/)
    expect(errors.e.htf).toMatch(/harus lebih besar/)
    expect(errors.a).toBeUndefined()
    expect(errors.c).toBeUndefined()
  })

  it('bars follow the chart candles inside the backend range', () => {
    expect(indicatorBars(1000)).toBe(1000)
    expect(indicatorBars(50)).toBe(200)
    expect(indicatorBars(5000)).toBe(3000)
    expect(overlaysRequest('ETHUSDT', '4h', 999, [])).toEqual({ symbol: 'ETHUSDT', timeframe: '4h', bars: 999, blocks: [] })
  })

  it('supports the catalog timeframes only', () => {
    expect(supportsIndicators('4h')).toBe(true)
    expect(supportsIndicators('1d')).toBe(true)
    expect(supportsIndicators('5m')).toBe(false)
  })

  it('labels with the block name and its values', () => {
    expect(indicatorLabel({ key: 'a', block: 'ema_trend', params: { length: '200' } }, block('ema_trend'))).toBe('Tren EMA · 200')
    expect(indicatorLabel({ key: 'a', block: 'rsi', params: { length: '14', level: '30', smooth: true } }, block('rsi'))).toBe('RSI · 14, 30')
    expect(indicatorLabel({ key: 'a', block: 'zzz', params: {} }, undefined)).toBe('zzz')
  })
})
