import { describe, expect, it } from 'vitest'
import {
  blocksForList,
  builderToSpec,
  changeRowBlock,
  coerceParam,
  newConditionRow,
  signalsForSide,
  specToBuilder,
  specSummary,
  type BuilderState,
} from './builder'
import { CATALOG, PRESET_SPEC } from './__fixtures__/catalog'

const rsi = CATALOG.blocks.find((b) => b.id === 'rsi')!

describe('specToBuilder ⇄ builderToSpec', () => {
  it('round-trips a preset and fills omitted params with catalog defaults', () => {
    const state = specToBuilder(PRESET_SPEC, CATALOG)
    expect(state.entry_long[0].params).toEqual({ swing_len: '7', mitigation: 'close' })
    expect(state.exit).toEqual({ slType: 'atr', slValue: '1.5', tpType: 'rr', tpValue: '2', opposite: true, maxBars: '' })
    const { spec, errors } = builderToSpec(state, CATALOG)
    expect(errors).toEqual({})
    expect(spec).toEqual({
      ...PRESET_SPEC,
      entry_long: [{ block: 'order_block', signal: 'bull_retest', params: { swing_len: 7, mitigation: 'close' } }],
      entry_short: [{ block: 'order_block', signal: 'bear_retest', params: { swing_len: 7, mitigation: 'close' } }],
    })
  })

  it('coerces types: int, float, bool, choice, and max_bars "" → null / "12" → 12', () => {
    const state = specToBuilder(CATALOG.presets[1].strategy, CATALOG)
    expect(state.entry_long[0].params).toEqual({ length: '14', level: '25', smooth: false })
    state.entry_long[0].params.smooth = true
    state.entry_long[0].params.level = '27.5'
    state.exit.maxBars = '12'
    const { spec, errors } = builderToSpec(state, CATALOG)
    expect(errors).toEqual({})
    expect(spec.entry_long[0].params).toEqual({ length: 14, level: 27.5, smooth: true })
    expect(spec.exit.max_bars).toBe(12)
    state.exit.maxBars = ''
    expect(builderToSpec(state, CATALOG).spec.exit.max_bars).toBeNull()
  })

  it('sends empty lists for a disabled side and requires an entry for an enabled side', () => {
    const state = specToBuilder(PRESET_SPEC, CATALOG)
    const longOnly: BuilderState = { ...state, direction: 'long' }
    const { spec } = builderToSpec(longOnly, CATALOG)
    expect(spec.entry_short).toEqual([])
    expect(spec.filters_short).toEqual([])
    expect(spec.entry_long).toHaveLength(1)
    const noEntry: BuilderState = { ...state, entry_short: [] }
    expect(builderToSpec(noEntry, CATALOG).errors.entry_short).toMatch(/minimal satu/)
  })

  it('reports errors by path in Indonesian', () => {
    const state = specToBuilder(PRESET_SPEC, CATALOG)
    state.entry_long[0].params.swing_len = '1'
    state.filters_long[0].params.length = '20.5'
    state.entry_short[0].signal = 'bull_retest'
    state.exit.slValue = '0'
    state.costs.feeBps = 'abc'
    const { errors } = builderToSpec(state, CATALOG)
    expect(errors['entry_long.0.swing_len']).toBe('Minimal 2.')
    expect(errors['filters_long.0.length']).toBe('Harus bilangan bulat.')
    expect(errors['entry_short.0.signal']).toMatch(/sinyal/)
    expect(errors['exit.slValue']).toBe('Minimal 0.1.')
    expect(errors['costs.feeBps']).toBe('Harus angka.')
  })

  it('checks exit values per type (backend limits) and the condition cap', () => {
    const state = specToBuilder(PRESET_SPEC, CATALOG)
    state.exit.slType = 'swing'
    state.exit.slValue = '0'
    state.exit.tpType = 'percent'
    state.exit.tpValue = '150'
    state.exit.maxBars = '1001'
    expect(builderToSpec(state, CATALOG).errors).toEqual({ 'exit.maxBars': 'Maksimal 1,000.' })
    state.exit.slType = 'percent'
    state.exit.slValue = '60'
    expect(builderToSpec(state, CATALOG).errors['exit.slValue']).toBe('Maksimal 50.')
    const many = { ...state, exit: { ...state.exit, slValue: '1', maxBars: '' }, entry_long: Array.from({ length: 7 }, () => state.entry_long[0]) }
    expect(builderToSpec(many, CATALOG).errors.entry_long).toBe('Maksimal 6 syarat.')
  })

  it('tp "none" needs no value; unknown blocks are flagged', () => {
    const state = specToBuilder(PRESET_SPEC, CATALOG)
    state.exit.tpType = 'none'
    state.exit.tpValue = ''
    expect(builderToSpec(state, CATALOG).errors['exit.tpValue']).toBeUndefined()
    const bad = specToBuilder({ ...PRESET_SPEC, entry_long: [{ block: 'nope', signal: 'x', params: { a: 1 } }] }, CATALOG)
    expect(bad.entry_long[0].params).toEqual({ a: '1' })
    expect(builderToSpec(bad, CATALOG).errors['entry_long.0.block']).toBe('Blok tidak dikenal.')
  })

  it('summarises a spec', () => {
    expect(specSummary(PRESET_SPEC)).toBe('Long & short · 2 syarat masuk · 2 filter')
  })
})

describe('catalog helpers', () => {
  it('filters signals by side (side + any)', () => {
    expect(signalsForSide(rsi, 'long').map((s) => s.id)).toEqual(['oversold', 'not_extreme'])
    expect(signalsForSide(rsi, 'short').map((s) => s.id)).toEqual(['overbought', 'not_extreme'])
  })

  it('groups usable blocks per list by category, respecting roles', () => {
    expect(blocksForList(CATALOG, 'entry_long').map((g) => [g.label, g.blocks.map((b) => b.id)])).toEqual([
      ['SMC', ['order_block']],
      ['Momentum', ['rsi']],
    ])
    expect(blocksForList(CATALOG, 'filters_short').map((g) => g.label)).toEqual(['SMC', 'Tren', 'Momentum'])
  })

  it('new rows and block changes reset signal + params to the defaults', () => {
    const row = newConditionRow(CATALOG, 'entry_short')!
    expect(row).toMatchObject({ block: 'order_block', signal: 'bear_retest', params: { swing_len: '5', mitigation: 'close' } })
    const changed = changeRowBlock(CATALOG, 'entry_short', row, 'rsi')
    expect(changed).toMatchObject({ key: row.key, block: 'rsi', signal: 'overbought', params: { length: '14', level: '30', smooth: false } })
  })
})

describe('coerceParam', () => {
  const swing = CATALOG.blocks[0].params[0]
  const mit = CATALOG.blocks[0].params[1]
  it('checks number bounds and choices', () => {
    expect(coerceParam(swing, '5')).toEqual({ value: 5 })
    expect(coerceParam(swing, '')).toEqual({ error: 'Wajib diisi.' })
    expect(coerceParam(swing, '31')).toEqual({ error: 'Maksimal 30.' })
    expect(coerceParam(mit, 'wick')).toEqual({ value: 'wick' })
    expect(coerceParam(mit, 'body')).toEqual({ error: 'Pilihan tidak dikenal.' })
  })
})
