import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { CATALOG } from '@/lib/studio/__fixtures__/catalog'
import { indicatorBlocks, type ChartIndicator } from '@/lib/chart/indicators'
import { IndicatorMenu } from './IndicatorMenu'

const IND: ChartIndicator = { key: 'a', block: 'ema_trend', params: { length: '200' } }

function open(props: Partial<React.ComponentProps<typeof IndicatorMenu>> = {}) {
  const handlers = { onAdd: vi.fn(), onChange: vi.fn(), onRemove: vi.fn() }
  render(
    <IndicatorMenu blocks={indicatorBlocks(CATALOG)} indicators={[IND]} errors={{}} supported {...handlers} {...props} />,
  )
  fireEvent.click(screen.getByRole('button', { name: /Indikator/ }))
  return handlers
}

describe('IndicatorMenu', () => {
  it('adds a block from the catalog list', () => {
    const h = open()
    fireEvent.click(screen.getByRole('button', { name: /^RSI/ }))
    expect(h.onAdd).toHaveBeenCalledWith(expect.objectContaining({ id: 'rsi' }))
    expect(screen.getByText('panel bawah')).toBeInTheDocument()
  })

  it('edits params, hides and removes an active indicator', () => {
    const h = open({ errors: { a: { length: 'Minimal 5.' } } })
    expect(screen.getByText('cek setting')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Tren EMA · 200/ }))
    const input = screen.getByLabelText(/Panjang EMA/)
    expect(screen.getByText('Minimal 5.')).toBeInTheDocument()
    fireEvent.change(input, { target: { value: '50' } })
    expect(h.onChange).toHaveBeenCalledWith({ ...IND, params: { length: '50' } })
    fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan Tren EMA' }))
    expect(h.onChange).toHaveBeenLastCalledWith({ ...IND, hidden: true })
    fireEvent.click(screen.getByRole('button', { name: 'Hapus Tren EMA' }))
    expect(h.onRemove).toHaveBeenCalledWith('a')
  })

  it('caps the list and explains unsupported timeframes', () => {
    const many = Array.from({ length: 8 }, (_, i) => ({ ...IND, key: `k${i}` }))
    open({ indicators: many, supported: false })
    expect(screen.getByText(/tersedia di timeframe 15m, 1h, 4h, dan 1D/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^RSI/ })).toBeDisabled()
  })
})
