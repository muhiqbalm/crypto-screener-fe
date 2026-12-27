/**
 * Typed test fixtures for Studio tests only (never imported by app code).
 * Shapes follow KONTRAK-STUDIO.md.
 */
import type { StrategySpec, StudioCatalog, StudioRunResponse } from '@/lib/api/types/studio'

export const PRESET_SPEC: StrategySpec = {
  direction: 'both',
  entry_long: [{ block: 'order_block', signal: 'bull_retest', params: { swing_len: 7 } }],
  entry_short: [{ block: 'order_block', signal: 'bear_retest', params: { swing_len: 7 } }],
  filters_long: [{ block: 'ema_trend', signal: 'above', params: { length: 200 } }],
  filters_short: [{ block: 'ema_trend', signal: 'below', params: { length: 200 } }],
  exit: { sl: { type: 'atr', value: 1.5 }, tp: { type: 'rr', value: 2 }, opposite_signal: true, max_bars: null },
  costs: { fee_bps: 5, slippage_bps: 2 },
}

export const CATALOG: StudioCatalog = {
  timeframes: ['15m', '1h', '4h', '1d'],
  blocks: [
    {
      id: 'order_block',
      name: 'Order Block',
      category: 'smc',
      description: 'Zona candle terakhir berlawanan sebelum dorongan kuat.',
      params: [
        { key: 'swing_len', label: 'Panjang swing', type: 'int', default: 5, min: 2, max: 30, step: 1 },
        { key: 'mitigation', label: 'Zona batal saat', type: 'choice', default: 'close', choices: ['wick', 'close'] },
      ],
      signals: [
        { id: 'bull_retest', label: 'Harga kembali ke OB bullish', side: 'long' },
        { id: 'bear_retest', label: 'Harga kembali ke OB bearish', side: 'short' },
      ],
      roles: ['entry', 'filter'],
      overlay: 'price',
    },
    {
      id: 'ema_trend',
      name: 'Tren EMA',
      category: 'tren',
      description: 'Harga di atas / di bawah EMA.',
      params: [{ key: 'length', label: 'Panjang EMA', type: 'int', default: 200, min: 5, max: 400, step: 1 }],
      signals: [
        { id: 'above', label: 'Di atas EMA', side: 'long' },
        { id: 'below', label: 'Di bawah EMA', side: 'short' },
      ],
      roles: ['filter'],
      overlay: 'price',
    },
    {
      id: 'rsi',
      name: 'RSI',
      category: 'momentum',
      description: 'Relative Strength Index.',
      params: [
        { key: 'length', label: 'Panjang', type: 'int', default: 14, min: 2, max: 100, step: 1 },
        { key: 'level', label: 'Level', type: 'float', default: 30, min: 0, max: 100, step: 0.5 },
        { key: 'smooth', label: 'Haluskan', type: 'bool', default: false },
      ],
      signals: [
        { id: 'oversold', label: 'RSI di bawah level', side: 'long' },
        { id: 'overbought', label: 'RSI di atas level', side: 'short' },
        { id: 'not_extreme', label: 'RSI tidak ekstrem', side: 'any' },
      ],
      roles: ['entry', 'filter'],
      overlay: 'pane',
    },
  ],
  presets: [
    { id: 'ob_trend', name: 'Order Block + tren EMA 200', description: 'OB searah tren.', strategy: PRESET_SPEC },
    {
      id: 'rsi_rev',
      name: 'RSI balik arah',
      description: 'RSI ekstrem.',
      strategy: {
        ...PRESET_SPEC,
        direction: 'long',
        entry_long: [{ block: 'rsi', signal: 'oversold', params: { level: 25 } }],
        entry_short: [],
        filters_long: [],
        filters_short: [],
      },
    },
  ],
}

const T0 = 1_735_000_000
export const STEP = 4 * 3600

export function runResponse(over: Partial<StudioRunResponse> = {}): StudioRunResponse {
  const candles = Array.from({ length: 50 }, (_, i) => ({ t: T0 + i * STEP, o: 100 + i, h: 102 + i, l: 99 + i, c: 101 + i, v: 1000 }))
  return {
    symbol: 'ETHUSDT',
    timeframe: '4h',
    candles,
    overlays: {
      lines: [{ id: 'ema_trend:200', label: 'EMA 200', pane: 'price', points: candles.map((c) => ({ t: c.t, v: c.c - 1 })) }],
      boxes: [{ id: 'ob:1', label: 'OB bullish', kind: 'ob_bull', t1: T0 + 3 * STEP, t2: null, top: 105, bottom: 103 }],
      markers: [{ t: T0 + 10 * STEP, kind: 'entry_long', price: 110, text: 'Long' }],
    },
    trades: [
      { side: 'long', entry_t: T0 + 10 * STEP, entry_price: 110, exit_t: T0 + 14 * STEP, exit_price: 114, pnl_pct: 3.6, r_multiple: 1.8, exit_reason: 'tp', sl: 108, tp: 114 },
      { side: 'short', entry_t: T0 + 20 * STEP, entry_price: 120, exit_t: T0 + 22 * STEP, exit_price: 122, pnl_pct: -1.7, r_multiple: -1, exit_reason: 'sl', sl: 122, tp: null },
    ],
    equity: [
      { t: T0, v: 100 },
      { t: T0 + 14 * STEP, v: 103.6 },
      { t: T0 + 22 * STEP, v: 101.8 },
    ],
    stats: {
      trades: 2,
      win_rate: 50,
      profit_factor: 2.1,
      total_return_pct: 1.8,
      max_drawdown_pct: 1.7,
      avg_r: 0.4,
      expectancy_pct: 0.95,
      from_t: T0,
      to_t: T0 + 49 * STEP,
      bars: 50,
    },
    signal_now: { side: 'long', t: T0 + 49 * STEP, reasons: ['Harga kembali ke OB bullish', 'Di atas EMA 200'] },
    warnings: ['Baru 2 trade: hasil belum bisa dipercaya (minimal 30).'],
    ...over,
  }
}
