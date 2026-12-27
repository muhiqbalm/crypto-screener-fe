'use client'

import { useId, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { CoinAvatar } from '@/components/ui/coin-avatar'
import { cn } from '@/lib/utils/cn'
import { coinOf, formatUsdCompact } from '@/lib/utils/format'
import type { StudioUniverseSymbol } from '@/lib/api/types/studio'

/** "eth", "ETH/USDT", "eth usdt", "ETHUSDT" → "ETHUSDT". null when it cannot be a USDT perp symbol. */
export function normalizeSymbol(input: string): string | null {
  let s = input.trim().toUpperCase().replace(/:USDT$/, '').replace(/[\s/_-]/g, '')
  if (!s) return null
  if (!s.endsWith('USDT')) s = `${s}USDT`
  return /^[A-Z0-9]{1,20}USDT$/.test(s) ? s : null
}

/** Universe rows matching a query (coin name prefix first, then contains). */
export function filterUniverse(rows: StudioUniverseSymbol[], query: string, limit = 50): StudioUniverseSymbol[] {
  const q = query.trim().toUpperCase().replace(/[\s/]/g, '')
  if (!q) return rows.slice(0, limit)
  const starts = rows.filter((r) => r.symbol.startsWith(q))
  const contains = rows.filter((r) => !r.symbol.startsWith(q) && r.symbol.includes(q))
  return [...starts, ...contains].slice(0, limit)
}

/**
 * Searchable coin picker (ARIA combobox): the top-200 Binance USD-M perps by
 * volume with BMTM-29 coins marked, plus free text for any other symbol
 * (Enter on a typed symbol uses it as-is; the backend answers 404 if unknown).
 */
export function CoinPicker({
  value,
  onChange,
  universe,
  loading,
  failed,
  compact,
}: {
  value: string
  onChange: (symbol: string) => void
  universe: StudioUniverseSymbol[]
  loading?: boolean
  failed?: boolean
  /** Toolbar size (Pasar → Chart): label for screen readers only, no helper line under the input. */
  compact?: boolean
}) {
  const id = useId()
  const listId = `${id}-list`
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const matches = useMemo(() => filterUniverse(universe, query), [universe, query])
  const typed = normalizeSymbol(query)
  const freeText = typed && !universe.some((u) => u.symbol === typed) ? typed : null
  const options: { symbol: string; row?: StudioUniverseSymbol }[] = [
    ...matches.map((row) => ({ symbol: row.symbol, row })),
    ...(freeText ? [{ symbol: freeText }] : []),
  ]
  const current = universe.find((u) => u.symbol === value)

  const pick = (symbol: string) => {
    onChange(symbol)
    setQuery('')
    setOpen(false)
    setActive(0)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActive((a) => Math.min(options.length - 1, a + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(0, a - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const o = open ? options[active] : undefined
      if (o) pick(o.symbol)
      else if (typed) pick(typed)
    } else if (e.key === 'Escape') {
      setOpen(false)
      setQuery('')
    }
  }

  return (
    <div className={cn('relative min-w-0', !compact && 'space-y-1')}>
      <label htmlFor={id} className={compact ? 'sr-only' : 'text-sm font-medium'}>
        {compact ? 'Cari koin' : 'Koin'}
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        <Input
          ref={inputRef}
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? `${id}-opt-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder={`${coinOf(value)} · cari koin lain`}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setOpen(true)
            setActive(0)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
          className={compact ? 'h-10 rounded-full pl-9 text-[15px] placeholder:text-foreground/80' : 'h-11 pl-9 text-base'}
        />
        {open && options.length > 0 && (
          <ul
            id={listId}
            role="listbox"
            aria-label="Daftar koin"
            className={cn(
              'absolute left-0 top-full z-30 mt-1 max-h-80 overflow-y-auto rounded-2xl border border-border bg-popover p-1 shadow-xl',
              compact ? 'w-[min(22rem,calc(100vw-2rem))]' : 'right-0',
            )}
          >
            {options.map((o, i) => (
              <li
                key={o.symbol}
                id={`${id}-opt-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault()
                  pick(o.symbol)
                }}
                onMouseEnter={() => setActive(i)}
                className={cn(
                  'flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm',
                  i === active ? 'bg-accent text-foreground' : 'text-muted-foreground',
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <CoinAvatar symbol={o.symbol} size="sm" />
                  <span className="num truncate font-semibold text-foreground">{o.symbol}</span>
                  {o.row?.in_bmtm29 && <span className="rounded-full bg-brand/15 px-1.5 text-2xs font-semibold text-brand">BMTM</span>}
                  {!o.row && <span className="text-2xs">pakai simbol ini</span>}
                </span>
                {o.row && <span className="num shrink-0 text-2xs">vol 24j {formatUsdCompact(o.row.quote_volume_24h)}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
      {!compact && (
        <p className="flex flex-wrap items-center gap-x-2 text-2xs text-muted-foreground">
          <span>
            Dipilih: <span className="num font-semibold text-foreground">{value}</span>
          </span>
          {current?.in_bmtm29 && <span className="rounded-full bg-brand/15 px-1.5 font-semibold text-brand">BMTM</span>}
          {loading && <span>memuat daftar koin…</span>}
          {failed && <span className="text-warn">daftar koin gagal dimuat; ketik simbol langsung</span>}
        </p>
      )}
    </div>
  )
}
