'use client'

import { ChevronDown, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Segmented } from '@/components/ui/segmented'
import { cn } from '@/lib/utils/cn'
import type { StudioCatalog, StudioDirection, StudioSlType, StudioTpType } from '@/lib/api/types/studio'
import {
  activeLists,
  blocksForList,
  changeRowBlock,
  findBlock,
  LIST_META,
  listErrorCount,
  newConditionRow,
  signalsForSide,
  SL_TYPES,
  TP_TYPES,
  type BuilderErrors,
  type BuilderState,
  type ConditionListId,
  type ConditionRow,
} from '@/lib/studio/builder'
import { ParamInput } from './ParamInput'

const SELECT =
  'flex h-10 w-full rounded-xl border border-input bg-transparent px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

const DIRECTIONS: { value: StudioDirection; label: string }[] = [
  { value: 'both', label: 'Long & short' },
  { value: 'long', label: 'Hanya long' },
  { value: 'short', label: 'Hanya short' },
]

function FieldError({ id, error }: { id: string; error?: string }) {
  if (!error) return null
  return (
    <p id={id} className="text-2xs text-bearish">
      {error}
    </p>
  )
}

function ConditionRowEditor({
  catalog,
  list,
  index,
  row,
  errors,
  onChange,
  onRemove,
}: {
  catalog: StudioCatalog
  list: ConditionListId
  index: number
  row: ConditionRow
  errors: BuilderErrors
  onChange: (r: ConditionRow) => void
  onRemove: () => void
}) {
  const meta = LIST_META[list]
  const groups = blocksForList(catalog, list)
  const block = findBlock(catalog, row.block)
  const signals = signalsForSide(block, meta.side)
  const base = `${list}.${index}`
  const idBase = `studio-${list}-${row.key}`
  const blockKnown = groups.some((g) => g.blocks.some((b) => b.id === row.block))

  return (
    <li className="space-y-3 rounded-2xl border border-border bg-background/30 p-4">
      <div className="flex items-start gap-2">
        <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0 space-y-1">
            <label htmlFor={`${idBase}-block`} className="text-sm font-medium">
              Blok
            </label>
            <select
              id={`${idBase}-block`}
              value={row.block}
              onChange={(e) => onChange(changeRowBlock(catalog, list, row, e.target.value))}
              aria-invalid={Boolean(errors[`${base}.block`])}
              aria-describedby={errors[`${base}.block`] ? `${idBase}-block-err` : undefined}
              className={cn(SELECT, errors[`${base}.block`] && 'border-bearish')}
            >
              {!blockKnown && (
                <option value={row.block} className="bg-popover">
                  {row.block} (tidak dikenal)
                </option>
              )}
              {groups.map((g) => (
                <optgroup key={g.category} label={g.label} className="bg-popover">
                  {g.blocks.map((b) => (
                    <option key={b.id} value={b.id} className="bg-popover">
                      {b.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <FieldError id={`${idBase}-block-err`} error={errors[`${base}.block`]} />
          </div>
          <div className="min-w-0 space-y-1">
            <label htmlFor={`${idBase}-signal`} className="text-sm font-medium">
              Sinyal
            </label>
            <select
              id={`${idBase}-signal`}
              value={row.signal}
              onChange={(e) => onChange({ ...row, signal: e.target.value })}
              aria-invalid={Boolean(errors[`${base}.signal`])}
              aria-describedby={errors[`${base}.signal`] ? `${idBase}-signal-err` : undefined}
              className={cn(SELECT, errors[`${base}.signal`] && 'border-bearish')}
            >
              {!signals.some((s) => s.id === row.signal) && (
                <option value={row.signal} className="bg-popover">
                  {row.signal ? `${row.signal} (tidak cocok)` : 'Pilih sinyal'}
                </option>
              )}
              {signals.map((s) => (
                <option key={s.id} value={s.id} className="bg-popover">
                  {s.label}
                </option>
              ))}
            </select>
            <FieldError id={`${idBase}-signal-err`} error={errors[`${base}.signal`]} />
          </div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onRemove}
          aria-label={`Hapus syarat ${index + 1} dari ${meta.label}`}
          title="Hapus syarat"
          className="mt-6 h-10 w-10 shrink-0 text-muted-foreground hover:text-bearish"
        >
          <X />
        </Button>
      </div>
      {block?.description && <p className="text-2xs leading-snug text-muted-foreground">{block.description}</p>}
      {block && block.params.length > 0 && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {block.params.map((p) => (
            <ParamInput
              key={p.key}
              id={`${idBase}-p-${p.key}`}
              spec={p}
              value={row.params[p.key]}
              error={errors[`${base}.${p.key}`]}
              onChange={(v) => onChange({ ...row, params: { ...row.params, [p.key]: v } })}
            />
          ))}
        </div>
      )}
    </li>
  )
}

function ConditionList({
  catalog,
  list,
  rows,
  errors,
  onChange,
}: {
  catalog: StudioCatalog
  list: ConditionListId
  rows: ConditionRow[]
  errors: BuilderErrors
  onChange: (rows: ConditionRow[]) => void
}) {
  const meta = LIST_META[list]
  const errCount = listErrorCount(errors, list)
  const canAdd = blocksForList(catalog, list).length > 0
  return (
    <details className="group rounded-2xl border border-border" open={meta.role === 'entry' || rows.length > 0 || errCount > 0 || undefined}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className={cn('text-base font-semibold', meta.side === 'long' ? 'text-bullish' : 'text-bearish')}>{meta.label}</span>
          <span className="text-sm text-muted-foreground">{rows.length} syarat</span>
          {errCount > 0 && <span className="text-sm text-bearish">perlu dicek</span>}
        </span>
        <ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="space-y-3 px-4 pb-4">
        <p className="text-2xs text-muted-foreground">{meta.hint}</p>
        {errors[list] && <p className="text-sm text-bearish">{errors[list]}</p>}
        {rows.length > 0 && (
          <ul className="space-y-3" aria-label={meta.label}>
            {rows.map((r, i) => (
              <ConditionRowEditor
                key={r.key}
                catalog={catalog}
                list={list}
                index={i}
                row={r}
                errors={errors}
                onChange={(next) => onChange(rows.map((x) => (x.key === r.key ? next : x)))}
                onRemove={() => onChange(rows.filter((x) => x.key !== r.key))}
              />
            ))}
          </ul>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!canAdd}
          onClick={() => {
            const row = newConditionRow(catalog, list)
            if (row) onChange([...rows, row])
          }}
          className="gap-1.5"
        >
          <Plus />
          Tambah syarat
        </Button>
      </div>
    </details>
  )
}

function NumberField({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  disabled,
  placeholder,
}: {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  error?: string
  hint?: string
  disabled?: boolean
  placeholder?: string
}) {
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <Input
        id={id}
        type="number"
        inputMode="decimal"
        step="any"
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-hint`}
        className={cn('font-mono tabular-nums', error && 'border-bearish')}
      />
      {error ? (
        <p id={`${id}-hint`} className="text-2xs text-bearish">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-2xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

/**
 * Rule builder: direction, entry / filter conditions per side (blocks grouped
 * by category, signals filtered by side, params from the catalog schema),
 * exits and costs. Pure form: the parent owns the state and runs it.
 */
export function StrategyBuilder({
  catalog,
  value,
  onChange,
  errors,
}: {
  catalog: StudioCatalog
  value: BuilderState
  onChange: (s: BuilderState) => void
  /** Shown after a run attempt; empty while the user is still editing. */
  errors: BuilderErrors
}) {
  const lists = activeLists(value.direction)
  const exit = value.exit
  const slUnit = SL_TYPES.find((t) => t.value === exit.slType)?.unit ?? ''
  const tpUnit = TP_TYPES.find((t) => t.value === exit.tpType)?.unit ?? ''
  const setExit = (patch: Partial<BuilderState['exit']>) => onChange({ ...value, exit: { ...exit, ...patch } })

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <span id="studio-direction-label" className="text-sm font-medium">
          Arah posisi
        </span>
        <div>
          <Segmented
            aria-label="Arah posisi"
            options={DIRECTIONS}
            value={value.direction}
            onChange={(direction) => onChange({ ...value, direction })}
          />
        </div>
      </div>

      <div className="space-y-3">
        {lists.map((list) => (
          <ConditionList
            key={list}
            catalog={catalog}
            list={list}
            rows={value[list]}
            errors={errors}
            onChange={(rows) => onChange({ ...value, [list]: rows })}
          />
        ))}
      </div>

      <fieldset className="space-y-3 rounded-2xl border border-border p-4">
        <legend className="px-1 text-base font-semibold">Keluar posisi</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0 space-y-1">
            <label htmlFor="studio-sl-type" className="text-sm font-medium">
              Stop loss
            </label>
            <select
              id="studio-sl-type"
              value={exit.slType}
              onChange={(e) => setExit({ slType: e.target.value as StudioSlType })}
              className={SELECT}
            >
              {SL_TYPES.map((t) => (
                <option key={t.value} value={t.value} className="bg-popover">
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <NumberField
            id="studio-sl-value"
            label={`Jarak SL (${slUnit})`}
            value={exit.slValue}
            onChange={(slValue) => setExit({ slValue })}
            error={errors['exit.slValue']}
          />
          <div className="min-w-0 space-y-1">
            <label htmlFor="studio-tp-type" className="text-sm font-medium">
              Take profit
            </label>
            <select
              id="studio-tp-type"
              value={exit.tpType}
              onChange={(e) => setExit({ tpType: e.target.value as StudioTpType })}
              className={SELECT}
            >
              {TP_TYPES.map((t) => (
                <option key={t.value} value={t.value} className="bg-popover">
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <NumberField
            id="studio-tp-value"
            label={exit.tpType === 'none' ? 'Jarak TP' : `Jarak TP (${tpUnit})`}
            value={exit.tpType === 'none' ? '' : exit.tpValue}
            disabled={exit.tpType === 'none'}
            placeholder={exit.tpType === 'none' ? 'tidak dipakai' : undefined}
            onChange={(tpValue) => setExit({ tpValue })}
            error={errors['exit.tpValue']}
          />
          <NumberField
            id="studio-max-bars"
            label="Tutup setelah (candle)"
            value={exit.maxBars}
            placeholder="tanpa batas"
            onChange={(maxBars) => setExit({ maxBars })}
            error={errors['exit.maxBars']}
            hint="Kosongkan kalau tidak perlu."
          />
          <div className="flex min-h-10 items-center justify-between gap-3 self-end rounded-xl border border-border px-3 py-2">
            <label htmlFor="studio-opposite" className="text-sm font-medium">
              Tutup saat sinyal berlawanan
            </label>
            <Switch id="studio-opposite" checked={exit.opposite} onCheckedChange={(opposite) => setExit({ opposite })} />
          </div>
        </div>
      </fieldset>

      <fieldset className="space-y-3 rounded-2xl border border-border p-4">
        <legend className="px-1 text-base font-semibold">Biaya</legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <NumberField
            id="studio-fee"
            label="Fee per transaksi (bps)"
            value={value.costs.feeBps}
            onChange={(feeBps) => onChange({ ...value, costs: { ...value.costs, feeBps } })}
            error={errors['costs.feeBps']}
            hint="1 bps = 0.01%. Dihitung saat masuk dan keluar."
          />
          <NumberField
            id="studio-slippage"
            label="Slippage (bps)"
            value={value.costs.slippageBps}
            onChange={(slippageBps) => onChange({ ...value, costs: { ...value.costs, slippageBps } })}
            error={errors['costs.slippageBps']}
            hint="Selisih harga isi dengan harga open candle berikutnya."
          />
        </div>
      </fieldset>
    </div>
  )
}
