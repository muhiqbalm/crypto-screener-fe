import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ParamInput, rangeHint } from './ParamInput'
import { CATALOG } from '@/lib/studio/__fixtures__/catalog'

const [swing, mitigation] = CATALOG.blocks[0].params
const [, level, smooth] = CATALOG.blocks[2].params

describe('ParamInput (from the catalog param schema)', () => {
  it('int → number input with min / max / step and a range hint', () => {
    const onChange = vi.fn()
    render(<ParamInput id="p1" spec={swing} value="5" onChange={onChange} />)
    const input = screen.getByLabelText(/Panjang swing/)
    expect(input).toHaveAttribute('type', 'number')
    expect(input).toHaveAttribute('min', '2')
    expect(input).toHaveAttribute('max', '30')
    expect(input).toHaveAttribute('step', '1')
    expect(input).toHaveValue(5)
    expect(screen.getByText('2–30')).toBeInTheDocument()
    fireEvent.change(input, { target: { value: '9' } })
    expect(onChange).toHaveBeenCalledWith('9')
  })

  it('float → decimal step from the schema', () => {
    render(<ParamInput id="p2" spec={level} value="30" onChange={() => {}} />)
    expect(screen.getByLabelText(/Level/)).toHaveAttribute('step', '0.5')
  })

  it('bool → switch', () => {
    const onChange = vi.fn()
    render(<ParamInput id="p3" spec={smooth} value={false} onChange={onChange} />)
    const sw = screen.getByRole('switch', { name: /Haluskan/ })
    expect(sw).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(sw)
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('choice → select with the choices', () => {
    const onChange = vi.fn()
    render(<ParamInput id="p4" spec={mitigation} value="close" onChange={onChange} />)
    const sel = screen.getByLabelText(/Zona batal saat/)
    expect(Array.from((sel as HTMLSelectElement).options).map((o) => o.value)).toEqual(['wick', 'close'])
    fireEvent.change(sel, { target: { value: 'wick' } })
    expect(onChange).toHaveBeenCalledWith('wick')
  })

  it('shows an error and marks the input invalid', () => {
    render(<ParamInput id="p5" spec={swing} value="1" onChange={() => {}} error="Minimal 2." />)
    expect(screen.getByLabelText(/Panjang swing/)).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('Minimal 2.')).toBeInTheDocument()
  })

  it('range hint variants', () => {
    expect(rangeHint({ ...swing, max: null })).toBe('min 2')
    expect(rangeHint({ ...swing, min: null })).toBe('maks 30')
    expect(rangeHint({ ...swing, min: null, max: null })).toBeNull()
  })
})
