import { describe, expect, it } from 'vitest'
import { cn } from './cn'

describe('cn', () => {
  it('keeps the tinted pill utility next to other classes', () => {
    expect(cn('rounded-full text-sm', 'pill-on')).toBe('rounded-full text-sm pill-on')
  })

  it('merges our own colour tokens like Tailwind colours', () => {
    expect(cn('border bg-card', 'border-edge')).toBe('border bg-card border-edge')
    expect(cn('bg-bullish', 'bg-bullish-fill')).toBe('bg-bullish-fill')
  })

  it('treats the custom 2xs/3xs sizes as font sizes, not colours', () => {
    expect(cn('text-2xs', 'text-muted-foreground')).toBe('text-2xs text-muted-foreground')
    expect(cn('text-sm', 'text-2xs')).toBe('text-2xs')
  })

  it('still merges ordinary conflicts', () => {
    expect(cn('text-bearish', 'text-bullish')).toBe('text-bullish')
    expect(cn('p-4', 'p-6')).toBe('p-6')
  })
})
