/**
 * Studio strategi builder state ⇄ StrategySpec (KONTRAK-STUDIO.md), pure.
 *
 * The form keeps numbers as strings while the user types (so "1." or "" can
 * be edited), and converts to a typed StrategySpec only when running. Every
 * param a block declares is sent explicitly, coerced and range-checked against
 * the catalog schema; the backend still validates (422 with Indonesian text).
 */
import type {
  StrategySpec,
  StudioBlock,
  StudioCatalog,
  StudioCategory,
  StudioCondition,
  StudioDirection,
  StudioParamSpec,
  StudioParamValue,
  StudioRole,
  StudioSignalSpec,
  StudioSlType,
  StudioTpType,
} from '@/lib/api/types/studio'
import { formatNumber } from '@/lib/utils/format'

/** Form value of one param: numbers as typed text, bools as booleans, choices as strings. */
export type ParamInputValue = string | boolean

export interface ConditionRow {
  /** Stable React key; not sent to the API. */
  key: string
  block: string
  signal: string
  params: Record<string, ParamInputValue>
}

export const CONDITION_LISTS = ['entry_long', 'entry_short', 'filters_long', 'filters_short'] as const
export type ConditionListId = (typeof CONDITION_LISTS)[number]

export interface BuilderState {
  direction: StudioDirection
  entry_long: ConditionRow[]
  entry_short: ConditionRow[]
  filters_long: ConditionRow[]
  filters_short: ConditionRow[]
  exit: {
    slType: StudioSlType
    slValue: string
    tpType: StudioTpType
    tpValue: string
    opposite: boolean
    /** '' = no limit (null). */
    maxBars: string
  }
  costs: { feeBps: string; slippageBps: string }
}

export const CATEGORY_ORDER: StudioCategory[] = ['smc', 'tren', 'momentum', 'volatilitas', 'volume']

export const CATEGORY_LABEL: Record<StudioCategory, string> = {
  smc: 'SMC',
  tren: 'Tren',
  momentum: 'Momentum',
  volatilitas: 'Volatilitas',
  volume: 'Volume',
}

export const LIST_META: Record<ConditionListId, { label: string; side: 'long' | 'short'; role: StudioRole; hint: string }> = {
  entry_long: { label: 'Masuk long', side: 'long', role: 'entry', hint: 'Semua syarat harus terpenuhi di candle yang sudah tutup.' },
  entry_short: { label: 'Masuk short', side: 'short', role: 'entry', hint: 'Semua syarat harus terpenuhi di candle yang sudah tutup.' },
  filters_long: { label: 'Filter long', side: 'long', role: 'filter', hint: 'Syarat tambahan; kosongkan kalau tidak perlu.' },
  filters_short: { label: 'Filter short', side: 'short', role: 'filter', hint: 'Syarat tambahan; kosongkan kalau tidak perlu.' },
}

export const SL_TYPES: { value: StudioSlType; label: string; unit: string }[] = [
  { value: 'atr', label: 'ATR', unit: '× ATR' },
  { value: 'percent', label: 'Persen', unit: '%' },
  // Beyond the last confirmed swing, plus value × ATR(14) as buffer (backend spec.py).
  { value: 'swing', label: 'Swing terakhir', unit: '+ × ATR' },
]

export const TP_TYPES: { value: StudioTpType; label: string; unit: string }[] = [
  { value: 'rr', label: 'Rasio R', unit: 'R' },
  { value: 'atr', label: 'ATR', unit: '× ATR' },
  { value: 'percent', label: 'Persen', unit: '%' },
  { value: 'none', label: 'Tanpa TP', unit: '' },
]

/** Exit value bounds per type, inclusive (same as the backend's spec.py _VALUE_LIMITS). */
export const SL_LIMITS: Record<StudioSlType, { min: number; max: number }> = {
  atr: { min: 0.1, max: 20 },
  percent: { min: 0.05, max: 50 },
  swing: { min: 0, max: 5 },
}
export const TP_LIMITS: Record<Exclude<StudioTpType, 'none'>, { min: number; max: number }> = {
  rr: { min: 0.1, max: 20 },
  atr: { min: 0.1, max: 50 },
  percent: { min: 0.05, max: 200 },
}

/** Other bounds (backend spec.py): max_bars 1..1000, fee and slippage 0..100 bps. */
export const FIELD_LIMITS = {
  maxBars: { min: 1, max: 1000 },
  feeBps: { min: 0, max: 100 },
  slippageBps: { min: 0, max: 100 },
} as const

/** Max conditions per list (backend MAX_CONDITIONS). */
export const MAX_CONDITIONS = 6

/** Starting point when the catalog has no preset (values from the contract example). */
export const BLANK_SPEC: StrategySpec = {
  direction: 'both',
  entry_long: [],
  entry_short: [],
  filters_long: [],
  filters_short: [],
  exit: { sl: { type: 'atr', value: 1.5 }, tp: { type: 'rr', value: 2 }, opposite_signal: true, max_bars: null },
  costs: { fee_bps: 5, slippage_bps: 2 },
}

let _seq = 0
function newKey(): string {
  _seq += 1
  return `c${_seq}`
}

// ── Catalog helpers ───────────────────────────────────────────────────────

export function findBlock(catalog: Pick<StudioCatalog, 'blocks'>, id: string): StudioBlock | undefined {
  return catalog.blocks.find((b) => b.id === id)
}

/** Signals a block offers for a side: the side itself plus `any`. */
export function signalsForSide(block: StudioBlock | undefined, side: 'long' | 'short'): StudioSignalSpec[] {
  return (block?.signals ?? []).filter((s) => s.side === side || s.side === 'any')
}

/** Blocks usable in a list (role + at least one signal for its side), grouped by category in a fixed order. */
export function blocksForList(
  catalog: Pick<StudioCatalog, 'blocks'>,
  list: ConditionListId,
): { category: StudioCategory; label: string; blocks: StudioBlock[] }[] {
  const meta = LIST_META[list]
  const usable = catalog.blocks.filter((b) => b.roles.includes(meta.role) && signalsForSide(b, meta.side).length > 0)
  const known = CATEGORY_ORDER.map((category) => ({
    category,
    label: CATEGORY_LABEL[category],
    blocks: usable.filter((b) => b.category === category),
  }))
  return known.filter((g) => g.blocks.length > 0)
}

/** Form value of a param from an API value (or the default). */
export function paramToInput(spec: StudioParamSpec, v: StudioParamValue | undefined): ParamInputValue {
  const value = v === undefined ? spec.default : v
  if (spec.type === 'bool') return value === true || value === 'true'
  return String(value ?? '')
}

export function defaultParams(block: StudioBlock | undefined): Record<string, ParamInputValue> {
  const out: Record<string, ParamInputValue> = {}
  for (const p of block?.params ?? []) out[p.key] = paramToInput(p, undefined)
  return out
}

/** New row for a list: first usable block (or the given one), its first signal for the side, default params. */
export function newConditionRow(
  catalog: Pick<StudioCatalog, 'blocks'>,
  list: ConditionListId,
  blockId?: string,
): ConditionRow | null {
  const groups = blocksForList(catalog, list)
  const block = blockId ? findBlock(catalog, blockId) : groups[0]?.blocks[0]
  if (!block) return null
  const signal = signalsForSide(block, LIST_META[list].side)[0]
  return { key: newKey(), block: block.id, signal: signal?.id ?? '', params: defaultParams(block) }
}

/** Switching the block of a row resets its signal and params (they belong to the old block). */
export function changeRowBlock(catalog: Pick<StudioCatalog, 'blocks'>, list: ConditionListId, row: ConditionRow, blockId: string): ConditionRow {
  const next = newConditionRow(catalog, list, blockId)
  return next ? { ...next, key: row.key } : row
}

// ── Spec → form ───────────────────────────────────────────────────────────

function conditionToRow(catalog: Pick<StudioCatalog, 'blocks'>, c: StudioCondition): ConditionRow {
  const block = findBlock(catalog, c.block)
  const params: Record<string, ParamInputValue> = {}
  for (const p of block?.params ?? []) params[p.key] = paramToInput(p, c.params?.[p.key])
  // Params the catalog does not know are kept, so the backend can report them.
  for (const [k, v] of Object.entries(c.params ?? {})) {
    if (!(k in params)) params[k] = typeof v === 'boolean' ? v : String(v)
  }
  return { key: newKey(), block: c.block, signal: c.signal, params }
}

const numText = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? '' : String(v))

/** Form state from a spec (preset or a scan's strategy). Missing params get the catalog defaults. */
export function specToBuilder(spec: StrategySpec, catalog: Pick<StudioCatalog, 'blocks'>): BuilderState {
  const rows = (list: StudioCondition[] | undefined) => (list ?? []).map((c) => conditionToRow(catalog, c))
  return {
    direction: spec.direction ?? 'both',
    entry_long: rows(spec.entry_long),
    entry_short: rows(spec.entry_short),
    filters_long: rows(spec.filters_long),
    filters_short: rows(spec.filters_short),
    exit: {
      slType: spec.exit?.sl?.type ?? 'atr',
      slValue: numText(spec.exit?.sl?.value),
      tpType: spec.exit?.tp?.type ?? 'rr',
      tpValue: numText(spec.exit?.tp?.value),
      opposite: spec.exit?.opposite_signal ?? true,
      maxBars: numText(spec.exit?.max_bars),
    },
    costs: { feeBps: numText(spec.costs?.fee_bps), slippageBps: numText(spec.costs?.slippage_bps) },
  }
}

// ── Form → spec ───────────────────────────────────────────────────────────

export type BuilderErrors = Record<string, string>

const fmt = (v: number) => formatNumber(v, { maxDigits: 6 })

/**
 * Coerces one form value to the API type and checks the schema bounds.
 * Returns the value or an Indonesian error.
 */
export function coerceParam(spec: StudioParamSpec, raw: ParamInputValue | undefined): { value: StudioParamValue } | { error: string } {
  if (spec.type === 'bool') return { value: raw === true || raw === 'true' }
  if (spec.type === 'choice') {
    const v = typeof raw === 'string' && raw !== '' ? raw : String(spec.default)
    if (spec.choices && spec.choices.length > 0 && !spec.choices.includes(v)) return { error: 'Pilihan tidak dikenal.' }
    return { value: v }
  }
  const text = typeof raw === 'string' ? raw.trim() : ''
  if (text === '') return { error: 'Wajib diisi.' }
  const n = Number(text)
  if (!Number.isFinite(n)) return { error: 'Harus angka.' }
  if (spec.type === 'int' && !Number.isInteger(n)) return { error: 'Harus bilangan bulat.' }
  if (spec.min !== null && spec.min !== undefined && n < spec.min) return { error: `Minimal ${fmt(spec.min)}.` }
  if (spec.max !== null && spec.max !== undefined && n > spec.max) return { error: `Maksimal ${fmt(spec.max)}.` }
  return { value: n }
}

function numberField(
  raw: string,
  key: string,
  limits: { min: number; max: number },
  errors: BuilderErrors,
  opts: { int?: boolean } = {},
): number {
  const text = raw.trim()
  const n = Number(text)
  if (text === '') errors[key] = 'Wajib diisi.'
  else if (!Number.isFinite(n)) errors[key] = 'Harus angka.'
  else if (opts.int && !Number.isInteger(n)) errors[key] = 'Harus bilangan bulat.'
  else if (n < limits.min) errors[key] = `Minimal ${fmt(limits.min)}.`
  else if (n > limits.max) errors[key] = `Maksimal ${fmt(limits.max)}.`
  return n
}

/** Which lists matter for a direction (filters/entries of a disabled side are not sent). */
export function activeLists(direction: StudioDirection): ConditionListId[] {
  if (direction === 'long') return ['entry_long', 'filters_long']
  if (direction === 'short') return ['entry_short', 'filters_short']
  return [...CONDITION_LISTS]
}

/**
 * Form state → StrategySpec. Errors are keyed by path:
 *   `entry_long` (list), `entry_long.0.block`, `entry_long.0.signal`,
 *   `entry_long.0.<param>`, `exit.slValue`, `costs.feeBps`, …
 * The spec is only meaningful when `errors` is empty. Lists of a disabled side
 * are sent empty.
 */
export function builderToSpec(state: BuilderState, catalog: Pick<StudioCatalog, 'blocks'>): { spec: StrategySpec; errors: BuilderErrors } {
  const errors: BuilderErrors = {}
  const lists = activeLists(state.direction)

  const convert = (list: ConditionListId): StudioCondition[] => {
    if (!lists.includes(list)) return []
    const meta = LIST_META[list]
    const rows = state[list]
    if (meta.role === 'entry' && rows.length === 0) errors[list] = 'Tambahkan minimal satu syarat masuk.'
    if (rows.length > MAX_CONDITIONS) errors[list] = `Maksimal ${MAX_CONDITIONS} syarat.`
    return rows.map((row, i) => {
      const base = `${list}.${i}`
      const block = findBlock(catalog, row.block)
      const params: Record<string, StudioParamValue> = {}
      if (!block) {
        errors[`${base}.block`] = 'Blok tidak dikenal.'
        return { block: row.block, signal: row.signal, params }
      }
      if (!block.roles.includes(meta.role)) errors[`${base}.block`] = meta.role === 'entry' ? 'Blok ini tidak bisa dipakai untuk masuk.' : 'Blok ini tidak bisa dipakai sebagai filter.'
      if (!signalsForSide(block, meta.side).some((s) => s.id === row.signal)) errors[`${base}.signal`] = 'Pilih sinyal untuk sisi ini.'
      for (const p of block.params) {
        const r = coerceParam(p, row.params[p.key])
        if ('error' in r) errors[`${base}.${p.key}`] = r.error
        else params[p.key] = r.value
      }
      return { block: row.block, signal: row.signal, params }
    })
  }

  const e = state.exit
  const slValue = numberField(e.slValue, 'exit.slValue', SL_LIMITS[e.slType] ?? SL_LIMITS.atr, errors)
  const tpValue = e.tpType === 'none' ? 0 : numberField(e.tpValue, 'exit.tpValue', TP_LIMITS[e.tpType] ?? TP_LIMITS.rr, errors)
  const maxBars = e.maxBars.trim() === '' ? null : numberField(e.maxBars, 'exit.maxBars', FIELD_LIMITS.maxBars, errors, { int: true })
  const feeBps = numberField(state.costs.feeBps, 'costs.feeBps', FIELD_LIMITS.feeBps, errors)
  const slippageBps = numberField(state.costs.slippageBps, 'costs.slippageBps', FIELD_LIMITS.slippageBps, errors)

  const spec: StrategySpec = {
    direction: state.direction,
    entry_long: convert('entry_long'),
    entry_short: convert('entry_short'),
    filters_long: convert('filters_long'),
    filters_short: convert('filters_short'),
    exit: {
      sl: { type: e.slType, value: slValue },
      tp: { type: e.tpType, value: tpValue },
      opposite_signal: e.opposite,
      max_bars: maxBars,
    },
    costs: { fee_bps: feeBps, slippage_bps: slippageBps },
  }
  return { spec, errors }
}

/** Errors inside one list (for a badge on a collapsed section). */
export function listErrorCount(errors: BuilderErrors, list: ConditionListId): number {
  return Object.keys(errors).filter((k) => k === list || k.startsWith(`${list}.`)).length
}

/** Stable text of a spec, to tell whether the form changed since the last run. */
export function specFingerprint(spec: StrategySpec): string {
  return JSON.stringify(spec)
}

/** One-line description of a spec for chips: "Long & short · 2 syarat masuk · 1 filter". */
export function specSummary(spec: StrategySpec): string {
  const dir = spec.direction === 'both' ? 'Long & short' : spec.direction === 'long' ? 'Hanya long' : 'Hanya short'
  const entries = spec.entry_long.length + spec.entry_short.length
  const filters = spec.filters_long.length + spec.filters_short.length
  return `${dir} · ${entries} syarat masuk · ${filters} filter`
}
