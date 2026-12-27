/**
 * Pasar → Chart indicator menu (TradingView "Indicators"), pure:
 * the chosen Studio blocks with their params, their localStorage format
 * (versioned + validated, per user) and the POST /studio/overlays request.
 */
import type { StudioBlock, StudioCatalog, StudioOverlayBlock, StudioOverlaysRequest, StudioParamValue } from '@/lib/api/types/studio'
import { coerceParam, defaultParams, paramToInput, type ParamInputValue } from '@/lib/studio/builder'

/** The backend draws at most 8 blocks per request. */
export const MAX_INDICATORS = 8
/** Timeframes the indicator engine supports (catalog timeframes); other chart timeframes show candles only. */
export const INDICATOR_TFS = ['15m', '1h', '4h', '1d'] as const
const MIN_BARS = 200
const MAX_BARS = 3000

export interface ChartIndicator {
  /** Stable id in the list (two EMAs with different lengths are two entries). */
  key: string
  block: string
  /** Form values (text for numbers, so a half-typed value can be shown). */
  params: Record<string, ParamInputValue>
  /** Hidden indicators stay in the list but are not requested. */
  hidden?: boolean
}

const STORAGE_PREFIX = 'bmtm.chart.indicators.v1'

/** localStorage key per user: `bmtm.chart.indicators.v1:<user>` (user = account id, or "anon"). */
export function indicatorsStorageKey(userId: string | null | undefined): string {
  return `${STORAGE_PREFIX}:${userId || 'anon'}`
}

let _seq = 0
function newKey(): string {
  _seq += 1
  return `i${Date.now().toString(36)}${_seq}`
}

/** Catalog blocks that draw something on the chart, in catalog order. */
export function indicatorBlocks(catalog: Pick<StudioCatalog, 'blocks'> | undefined): StudioBlock[] {
  return (catalog?.blocks ?? []).filter((b) => b.overlay === 'price' || b.overlay === 'pane')
}

export function newIndicator(block: StudioBlock): ChartIndicator {
  return { key: newKey(), block: block.id, params: defaultParams(block) }
}

export function supportsIndicators(tf: string): boolean {
  return (INDICATOR_TFS as readonly string[]).includes(tf)
}

/** Bars to request: the chart's candle count inside the backend range. */
export function indicatorBars(candleCount: number): number {
  return Math.min(MAX_BARS, Math.max(MIN_BARS, Math.round(candleCount) || MIN_BARS))
}

function isParamValue(v: unknown): v is ParamInputValue {
  return typeof v === 'string' || typeof v === 'boolean'
}

/** Validated list from storage text; anything malformed is dropped (never throws). */
export function parseIndicators(raw: string | null | undefined): ChartIndicator[] {
  if (!raw) return []
  let data: unknown
  try {
    data = JSON.parse(raw)
  } catch {
    return []
  }
  if (!data || typeof data !== 'object' || (data as { v?: unknown }).v !== 1) return []
  const list = (data as { indicators?: unknown }).indicators
  if (!Array.isArray(list)) return []
  const out: ChartIndicator[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const { key, block, params, hidden } = item as Record<string, unknown>
    if (typeof key !== 'string' || !key || typeof block !== 'string' || !block) continue
    if (!params || typeof params !== 'object' || Array.isArray(params)) continue
    const clean: Record<string, ParamInputValue> = {}
    for (const [k, v] of Object.entries(params as Record<string, unknown>)) if (isParamValue(v)) clean[k] = v
    out.push({ key, block, params: clean, ...(hidden === true ? { hidden: true } : {}) })
    if (out.length >= MAX_INDICATORS) break
  }
  return out
}

export function serializeIndicators(list: ChartIndicator[]): string {
  return JSON.stringify({ v: 1, indicators: list.slice(0, MAX_INDICATORS) })
}

export function loadIndicators(storage: Storage | null, key: string): ChartIndicator[] {
  try {
    return parseIndicators(storage?.getItem(key))
  } catch {
    return []
  }
}

export function saveIndicators(storage: Storage | null, key: string, list: ChartIndicator[]): void {
  try {
    if (list.length === 0) storage?.removeItem(key)
    else storage?.setItem(key, serializeIndicators(list))
  } catch {
    // storage full or blocked: the menu still works for this visit
  }
}

/**
 * Drop entries whose block is no longer a chart block in the catalog, and
 * fill params the stored entry does not have (a new catalog param) with defaults.
 */
export function reconcileIndicators(list: ChartIndicator[], catalog: Pick<StudioCatalog, 'blocks'>): ChartIndicator[] {
  const blocks = new Map(indicatorBlocks(catalog).map((b) => [b.id, b]))
  return list
    .filter((i) => blocks.has(i.block))
    .map((i) => {
      const b = blocks.get(i.block) as StudioBlock
      const params: Record<string, ParamInputValue> = {}
      for (const p of b.params) params[p.key] = p.key in i.params ? i.params[p.key] : paramToInput(p, undefined)
      return { ...i, params }
    })
}

export type IndicatorErrors = Record<string, Record<string, string>>

/**
 * Visible indicators → request blocks, with per-field errors (indicator key →
 * param key → message). An indicator with an error is left out of the request
 * until it is fixed, so the others keep drawing.
 */
export function indicatorRequestBlocks(
  list: ChartIndicator[],
  catalog: Pick<StudioCatalog, 'blocks'>,
  chartTf: string,
): { blocks: StudioOverlayBlock[]; errors: IndicatorErrors } {
  const byId = new Map(indicatorBlocks(catalog).map((b) => [b.id, b]))
  const blocks: StudioOverlayBlock[] = []
  const errors: IndicatorErrors = {}
  for (const ind of list) {
    const b = byId.get(ind.block)
    if (!b) continue
    const params: Record<string, StudioParamValue> = {}
    const errs: Record<string, string> = {}
    for (const p of b.params) {
      const r = coerceParam(p, ind.params[p.key])
      if ('error' in r) errs[p.key] = r.error
      else params[p.key] = r.value
    }
    if (b.id === 'ema_cross' || b.id === 'macd') {
      if (typeof params.fast === 'number' && typeof params.slow === 'number' && params.fast >= params.slow)
        errs.fast = 'EMA cepat harus lebih kecil dari EMA lambat.'
    }
    if (b.id === 'rsi' && typeof params.lower === 'number' && typeof params.upper === 'number' && params.lower >= params.upper)
      errs.lower = 'Batas bawah harus lebih kecil dari batas atas.'
    if (b.id === 'atr_filter' && typeof params.min_pct === 'number' && typeof params.max_pct === 'number' && params.min_pct >= params.max_pct)
      errs.min_pct = 'ATR minimal harus lebih kecil dari ATR maksimal.'
    const htf = htfError(ind, chartTf)
    if (htf) errs.htf = htf
    if (Object.keys(errs).length > 0) {
      errors[ind.key] = errs
      continue
    }
    if (!ind.hidden) blocks.push({ block: b.id, params })
  }
  return { blocks, errors }
}

/** `htf_ema` needs a higher timeframe than the chart: the error to show, or null. */
function htfError(ind: ChartIndicator, chartTf: string): string | null {
  if (ind.block !== 'htf_ema') return null
  const order = ['15m', '1h', '4h', '1d', '1w']
  const htf = typeof ind.params.htf === 'string' ? ind.params.htf : ''
  const a = order.indexOf(htf)
  const b = order.indexOf(chartTf)
  return a >= 0 && b >= 0 && a <= b ? `Timeframe besar (${htf}) harus lebih besar dari timeframe chart (${chartTf}).` : null
}

export function overlaysRequest(
  symbol: string,
  timeframe: string,
  candleCount: number,
  blocks: StudioOverlayBlock[],
): StudioOverlaysRequest {
  return { symbol, timeframe, bars: indicatorBars(candleCount), blocks }
}

/** Short label for the chip / legend: "EMA tren · 200", "RSI · 14, 30, 70". */
export function indicatorLabel(ind: ChartIndicator, block: StudioBlock | undefined): string {
  if (!block) return ind.block
  const nums = block.params
    .filter((p) => p.type === 'int' || p.type === 'float' || p.type === 'choice')
    .map((p) => ind.params[p.key])
    .filter((v): v is string => typeof v === 'string' && v !== '')
  return nums.length ? `${block.name} · ${nums.join(', ')}` : block.name
}
