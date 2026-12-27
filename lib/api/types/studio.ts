/**
 * Studio strategi API types. Source of truth: KONTRAK-STUDIO.md (shared with
 * the backend). Times are unix seconds (UTC); symbols look like `ETHUSDT`.
 * Field names stay English; UI copy is Indonesian.
 */

export type StudioCategory = 'smc' | 'tren' | 'momentum' | 'volatilitas' | 'volume'
export type StudioParamType = 'int' | 'float' | 'bool' | 'choice'
export type StudioSignalSide = 'long' | 'short' | 'any'
export type StudioRole = 'entry' | 'filter'
export type StudioOverlay = 'price' | 'pane' | null

export type StudioParamValue = number | boolean | string

export interface StudioParamSpec {
  key: string
  label: string
  type: StudioParamType
  default: StudioParamValue
  min?: number | null
  max?: number | null
  step?: number | null
  choices?: string[] | null
}

export interface StudioSignalSpec {
  id: string
  label: string
  side: StudioSignalSide
}

export interface StudioBlock {
  id: string
  name: string
  category: StudioCategory
  description: string
  params: StudioParamSpec[]
  signals: StudioSignalSpec[]
  roles: StudioRole[]
  overlay: StudioOverlay
}

export interface StudioPreset {
  id: string
  name: string
  description: string
  strategy: StrategySpec
}

export interface StudioCatalog {
  timeframes: string[]
  blocks: StudioBlock[]
  presets: StudioPreset[]
}

// ── StrategySpec ──────────────────────────────────────────────────────────

export type StudioDirection = 'long' | 'short' | 'both'
export type StudioSlType = 'atr' | 'percent' | 'swing'
export type StudioTpType = 'rr' | 'atr' | 'percent' | 'none'

export interface StudioCondition {
  block: string
  signal: string
  params?: Record<string, StudioParamValue>
}

export interface StrategySpec {
  direction: StudioDirection
  entry_long: StudioCondition[]
  entry_short: StudioCondition[]
  filters_long: StudioCondition[]
  filters_short: StudioCondition[]
  exit: {
    sl: { type: StudioSlType; value: number }
    tp: { type: StudioTpType; value: number }
    opposite_signal: boolean
    max_bars: number | null
  }
  costs: { fee_bps: number; slippage_bps: number }
}

// ── Run one symbol ────────────────────────────────────────────────────────

export interface StudioRunRequest {
  symbol: string
  timeframe: string
  bars?: number
  strategy: StrategySpec
}

export interface StudioCandle {
  t: number
  o: number
  h: number
  l: number
  c: number
  v: number
}

export interface StudioPoint {
  t: number
  v: number
}

/** Line point; `v: null` is a gap (e.g. Supertrend up/down halves). */
export interface StudioLinePoint {
  t: number
  v: number | null
}

export interface StudioLine {
  id: string
  label: string
  pane: 'price' | 'lower'
  /** Lower-pane lines: same group = same pane (MACD + Signal + Histogram); groups have their own scale. */
  group?: string | null
  /** Structure levels (BOS / CHoCH / sweeps) are 2-point horizontal lines. */
  points: StudioLinePoint[]
}

export type StudioBoxKind = 'ob_bull' | 'ob_bear' | 'fvg_bull' | 'fvg_bear' | 'zone'

export interface StudioBox {
  id: string
  label: string
  kind: StudioBoxKind
  t1: number
  /** null: still active up to the last bar. */
  t2: number | null
  top: number
  bottom: number
}

export type StudioMarkerKind = 'entry_long' | 'entry_short' | 'exit_tp' | 'exit_sl' | 'exit_other'

export interface StudioMarker {
  t: number
  kind: StudioMarkerKind
  price: number
  text: string
}

export type StudioExitReason = 'tp' | 'sl' | 'opposite' | 'max_bars' | 'end'

export interface StudioTrade {
  side: 'long' | 'short'
  entry_t: number
  entry_price: number
  exit_t: number
  exit_price: number
  pnl_pct: number
  r_multiple: number | null
  exit_reason: StudioExitReason
  sl?: number | null
  /** null when tp.type is `none`. */
  tp?: number | null
}

export interface StudioStats {
  trades: number
  win_rate: number | null
  profit_factor: number | null
  total_return_pct: number | null
  max_drawdown_pct: number | null
  avg_r: number | null
  expectancy_pct: number | null
  from_t: number
  to_t: number
  bars: number
}

export interface StudioSignalNow {
  side: 'long' | 'short'
  t: number
  reasons: string[]
}

/** One indicator for POST /studio/overlays: a catalog block with a drawing (`overlay` price / pane). */
export interface StudioOverlayBlock {
  block: string
  params?: Record<string, StudioParamValue>
}

/** POST /api/v1/studio/overlays: the Pasar chart's indicators (max 8 blocks, bars 200..3000). */
export interface StudioOverlaysRequest {
  symbol: string
  timeframe: string
  bars?: number
  blocks: StudioOverlayBlock[]
}

/** Candles + indicator drawings, no strategy (`markers` is always empty). */
export interface StudioOverlaysResponse {
  symbol: string
  timeframe: string
  candles: StudioCandle[]
  overlays: {
    lines: StudioLine[]
    boxes: StudioBox[]
    markers: StudioMarker[]
  }
}

export interface StudioRunResponse {
  symbol: string
  timeframe: string
  candles: StudioCandle[]
  overlays: {
    lines: StudioLine[]
    boxes: StudioBox[]
    markers: StudioMarker[]
  }
  trades: StudioTrade[]
  equity: StudioPoint[]
  stats: StudioStats
  signal_now: StudioSignalNow | null
  warnings: string[]
}

// ── Universe ──────────────────────────────────────────────────────────────

export interface StudioUniverseSymbol {
  symbol: string
  quote_volume_24h: number | null
  in_bmtm29: boolean
}

export interface StudioUniverse {
  updated_at: number
  symbols: StudioUniverseSymbol[]
}

// ── Scanner ───────────────────────────────────────────────────────────────

export type StudioUniverseId = 'bmtm29' | 'top50' | 'top100' | 'top200'
export type StudioScanStatus = 'queued' | 'running' | 'done' | 'error' | 'cancelled'

export interface StudioScanRequest {
  timeframe: string
  universe: StudioUniverseId
  bars?: number
  strategy: StrategySpec
}

export interface StudioScanCreateResponse {
  scan_id: number
  status: StudioScanStatus
}

export interface StudioScanRowStats {
  trades: number
  win_rate: number | null
  profit_factor: number | null
  total_return_pct: number | null
  max_drawdown_pct: number | null
}

export interface StudioScanRow {
  symbol: string
  quote_volume_24h: number | null
  last_price: number | null
  signal_now: StudioSignalNow | null
  bars_since_last_signal: number | null
  stats: StudioScanRowStats
}

export interface StudioScanError {
  symbol: string
  message: string
}

export interface StudioScan {
  scan_id: number
  status: StudioScanStatus
  created_at: number
  finished_at: number | null
  timeframe: string
  universe: StudioUniverseId
  progress: { done: number; total: number }
  bars?: number
  /** Indonesian message when status is `error`. */
  error?: string | null
  /** Absent in the recent-scans list. Sorted: current signals first. */
  results?: StudioScanRow[]
  errors?: StudioScanError[]
  /** The normalised StrategySpec the scan ran (detail only). */
  strategy?: StrategySpec
}

export interface StudioScanCancelResponse {
  scan_id: number
  status: StudioScanStatus
}
