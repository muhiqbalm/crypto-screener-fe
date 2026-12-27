'use client'

import { useState } from 'react'
import { ChevronDown, Eye, EyeOff, Loader2, Plus, SlidersHorizontal, X } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ParamInput } from '@/components/studio/ParamInput'
import { cn } from '@/lib/utils/cn'
import type { StudioBlock } from '@/lib/api/types/studio'
import { CATEGORY_LABEL, CATEGORY_ORDER } from '@/lib/studio/builder'
import { MAX_INDICATORS, indicatorLabel, type ChartIndicator, type IndicatorErrors } from '@/lib/chart/indicators'

type IndicatorListProps = {
  /** Catalog blocks that draw something (indicatorBlocks). */
  blocks: StudioBlock[]
  indicators: ChartIndicator[]
  errors: IndicatorErrors
  onAdd: (block: StudioBlock) => void
  onChange: (ind: ChartIndicator) => void
  onRemove: (key: string) => void
  /** False on chart timeframes the engine does not cover (1m, 5m, 30m). */
  supported: boolean
  catalogFailed?: boolean
}

/**
 * The indicator list itself: active indicators (edit params, hide, remove) and
 * the catalog to add from. Shown in the "Indikator" popover of the toolbar and
 * inline in the Indikator tab of the chart side panel. Rows are 44px tall on
 * touch screens.
 */
export function IndicatorList({ blocks, indicators, errors, onAdd, onChange, onRemove, supported, catalogFailed }: IndicatorListProps) {
  const [open, setOpen] = useState<string | null>(null)
  const byId = new Map(blocks.map((b) => [b.id, b]))
  const full = indicators.length >= MAX_INDICATORS
  const groups = CATEGORY_ORDER.map((c) => ({ c, blocks: blocks.filter((b) => b.category === c) })).filter((g) => g.blocks.length > 0)

  return (
    <>
      <div className="border-b border-border px-4 py-3">
        <p className="text-[15px] font-bold">Indikator</p>
        <p className="text-2xs text-muted-foreground">
          Dihitung server dari candle perp yang sudah tutup, jadi tidak repaint: candle yang sedang berjalan belum punya nilai.
        </p>
        {!supported && (
          <p className="mt-2 rounded-lg bg-warn/10 px-2 py-1.5 text-2xs text-warn">
            Indikator tersedia di timeframe 15m, 1h, 4h, dan 1D. Pilihanmu tetap tersimpan.
          </p>
        )}
      </div>

      {indicators.length > 0 && (
        <ul className="divide-y divide-border border-b border-border" aria-label="Indikator aktif">
          {indicators.map((ind) => {
            const b = byId.get(ind.block)
            const errs = errors[ind.key] ?? {}
            const hasErr = Object.keys(errs).length > 0
            const expanded = open === ind.key
            return (
              <li key={ind.key} className="px-3 py-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setOpen(expanded ? null : ind.key)}
                    aria-expanded={expanded}
                    className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg px-1 py-1 text-left lg:min-h-0 text-sm hover:bg-accent"
                  >
                    <ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', !expanded && '-rotate-90')} aria-hidden="true" />
                    <span className={cn('truncate font-medium', ind.hidden && 'text-muted-foreground line-through')}>{indicatorLabel(ind, b)}</span>
                    {hasErr && <span className="shrink-0 text-2xs text-bearish">cek setting</span>}
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange({ ...ind, hidden: !ind.hidden })}
                    aria-label={ind.hidden ? `Tampilkan ${b?.name ?? ind.block}` : `Sembunyikan ${b?.name ?? ind.block}`}
                    title={ind.hidden ? 'Tampilkan' : 'Sembunyikan'}
                    className="grid h-11 w-11 shrink-0 cursor-pointer lg:h-8 lg:w-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
                  >
                    {ind.hidden ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemove(ind.key)}
                    aria-label={`Hapus ${b?.name ?? ind.block}`}
                    title="Hapus"
                    className="grid h-11 w-11 shrink-0 cursor-pointer lg:h-8 lg:w-8 place-items-center rounded-lg text-muted-foreground hover:bg-accent hover:text-bearish"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                {expanded && b && (
                  <div className="mt-2 grid grid-cols-2 gap-3 pb-1 pl-7">
                    {b.params.map((p) => (
                      <div key={p.key} className={p.type === 'bool' ? 'col-span-2' : undefined}>
                        <ParamInput
                          id={`ind-${ind.key}-${p.key}`}
                          spec={p}
                          value={ind.params[p.key]}
                          error={errs[p.key]}
                          onChange={(v) => onChange({ ...ind, params: { ...ind.params, [p.key]: v } })}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}

      <div className="px-3 py-2">
        <p className="px-1 pb-1 text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
          Tambah {full && `(maksimal ${MAX_INDICATORS})`}
        </p>
        {catalogFailed && <p className="px-1 py-2 text-2xs text-warn">Daftar indikator gagal dimuat. Coba muat ulang halaman.</p>}
        {groups.map((g) => (
          <div key={g.c} className="py-1">
            <p className="px-1 text-2xs text-muted-foreground">{CATEGORY_LABEL[g.c]}</p>
            <ul>
              {g.blocks.map((b) => (
                <li key={b.id}>
                  <button
                    type="button"
                    disabled={full}
                    onClick={() => {
                      onAdd(b)
                      setOpen(null)
                    }}
                    className="flex min-h-11 w-full cursor-pointer items-start gap-2 rounded-lg px-1 py-1.5 text-left lg:min-h-0 hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Plus className="mt-0.5 h-4 w-4 shrink-0 text-info" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">
                        {b.name}
                        {b.overlay === 'pane' && <span className="ml-1.5 text-2xs font-normal text-muted-foreground">panel bawah</span>}
                      </span>
                      <span className="block truncate text-2xs text-muted-foreground">{b.description}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </>
  )
}

/**
 * TradingView-style "Indikator" button: add / remove / hide Studio blocks on
 * the chart (EMA, Supertrend, Bollinger, Donchian, OB / FVG zones, BOS / CHoCH,
 * sweeps, RSI / MACD / ADX in lower panes) and edit their parameters.
 */
export function IndicatorMenu({ loading, ...props }: IndicatorListProps & { loading?: boolean }) {
  const { indicators } = props
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-full border bg-muted/40 px-4 text-[15px] font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          Indikator
          {indicators.length > 0 && (
            <span className="num rounded-full bg-info/15 px-1.5 text-[13px] text-info">{indicators.length}</span>
          )}
          {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-label="Memuat indikator" />}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[380px] max-h-[min(75vh,640px)] overflow-y-auto rounded-2xl p-0">
        <IndicatorList {...props} />
      </PopoverContent>
    </Popover>
  )
}
