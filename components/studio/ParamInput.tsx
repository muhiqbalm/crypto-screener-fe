'use client'

import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils/cn'
import type { StudioParamSpec } from '@/lib/api/types/studio'
import type { ParamInputValue } from '@/lib/studio/builder'

const SELECT =
  'flex h-10 w-full rounded-xl border border-input bg-transparent px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

/** Range hint under a number input: "2–30" / "min 2" / "maks 30". */
export function rangeHint(spec: StudioParamSpec): string | null {
  const has = (v: number | null | undefined): v is number => v !== null && v !== undefined
  if (has(spec.min) && has(spec.max)) return `${spec.min}–${spec.max}`
  if (has(spec.min)) return `min ${spec.min}`
  if (has(spec.max)) return `maks ${spec.max}`
  return null
}

/**
 * One block parameter, generated from the catalog schema:
 * int / float → number input (min, max, step), bool → switch, choice → select.
 */
export function ParamInput({
  spec,
  value,
  onChange,
  id,
  error,
}: {
  spec: StudioParamSpec
  value: ParamInputValue | undefined
  onChange: (v: ParamInputValue) => void
  id: string
  error?: string
}) {
  if (spec.type === 'bool') {
    return (
      <div className="flex min-h-10 items-center justify-between gap-3 rounded-xl border border-border px-3 py-2">
        <label htmlFor={id} className="text-sm font-medium">
          {spec.label}
        </label>
        <Switch id={id} checked={value === true} onCheckedChange={(c) => onChange(c)} />
      </div>
    )
  }

  const hint = spec.type === 'choice' ? null : rangeHint(spec)
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={id} className="flex items-baseline justify-between gap-2 text-sm font-medium">
        <span className="truncate">{spec.label}</span>
        {hint && <span className="num shrink-0 text-2xs font-normal text-muted-foreground">{hint}</span>}
      </label>
      {spec.type === 'choice' ? (
        <select
          id={id}
          value={typeof value === 'string' ? value : String(spec.default)}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={Boolean(error)}
          className={cn(SELECT, error && 'border-bearish')}
        >
          {(spec.choices ?? []).map((c) => (
            <option key={c} value={c} className="bg-popover">
              {c}
            </option>
          ))}
        </select>
      ) : (
        <Input
          id={id}
          type="number"
          inputMode={spec.type === 'int' ? 'numeric' : 'decimal'}
          step={spec.step ?? (spec.type === 'int' ? 1 : 'any')}
          min={spec.min ?? undefined}
          max={spec.max ?? undefined}
          value={typeof value === 'string' ? value : ''}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-err` : undefined}
          className={cn('font-mono tabular-nums', error && 'border-bearish')}
        />
      )}
      {error && (
        <p id={`${id}-err`} className="text-2xs text-bearish">
          {error}
        </p>
      )}
    </div>
  )
}
