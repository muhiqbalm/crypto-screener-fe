import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { CoinPicker, filterUniverse, normalizeSymbol } from './CoinPicker'
import type { StudioUniverseSymbol } from '@/lib/api/types/studio'

const U: StudioUniverseSymbol[] = [
  { symbol: 'BTCUSDT', quote_volume_24h: 1.2e10, in_bmtm29: true },
  { symbol: 'ETHUSDT', quote_volume_24h: 8e9, in_bmtm29: true },
  { symbol: 'WIFUSDT', quote_volume_24h: 4e8, in_bmtm29: false },
  { symbol: 'SETHUSDT', quote_volume_24h: 1e6, in_bmtm29: false },
]

describe('symbol helpers', () => {
  it('normalises free text to a USDT perp symbol', () => {
    expect(normalizeSymbol('eth')).toBe('ETHUSDT')
    expect(normalizeSymbol('ETH/USDT')).toBe('ETHUSDT')
    expect(normalizeSymbol('1000pepe usdt')).toBe('1000PEPEUSDT')
    expect(normalizeSymbol('ETH/USDT:USDT')).toBe('ETHUSDT')
    expect(normalizeSymbol('  ')).toBeNull()
    expect(normalizeSymbol('<script>')).toBeNull()
  })

  it('ranks prefix matches before contains matches', () => {
    expect(filterUniverse(U, 'eth').map((r) => r.symbol)).toEqual(['ETHUSDT', 'SETHUSDT'])
    expect(filterUniverse(U, '')).toHaveLength(4)
  })
})

describe('CoinPicker', () => {
  it('marks BMTM coins and picks with the keyboard', () => {
    const onChange = vi.fn()
    render(<CoinPicker value="ETHUSDT" onChange={onChange} universe={U} />)
    const box = screen.getByRole('combobox', { name: 'Koin' })
    fireEvent.change(box, { target: { value: 'w' } })
    expect(screen.getByRole('listbox')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /WIFUSDT/ })).toBeInTheDocument()
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith('WIFUSDT')
  })

  it('allows any symbol as free text', () => {
    const onChange = vi.fn()
    render(<CoinPicker value="ETHUSDT" onChange={onChange} universe={U} />)
    const box = screen.getByRole('combobox', { name: 'Koin' })
    fireEvent.change(box, { target: { value: 'tia' } })
    const opt = screen.getByRole('option', { name: /TIAUSDT/ })
    expect(opt).toHaveTextContent('pakai simbol ini')
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith('TIAUSDT')
  })

  it('shows the BMTM badge for the current BMTM coin', () => {
    render(<CoinPicker value="BTCUSDT" onChange={() => {}} universe={U} />)
    expect(screen.getByText('BMTM')).toBeInTheDocument()
  })
})
