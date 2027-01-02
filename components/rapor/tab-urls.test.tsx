import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

/** Filters inside the Sinyal tab must not drop `?tab=sinyal` (they used to own the whole query string). */

const nav = vi.hoisted(() => ({ search: 'tab=sinyal&type=tier_c&split=1', replace: vi.fn() }))

vi.mock('next/navigation', () => ({
  usePathname: () => '/rapor',
  useSearchParams: () => new URLSearchParams(nav.search),
  useRouter: () => ({ push: vi.fn(), replace: nav.replace }),
}))
vi.mock('@/lib/queries/ledger', () => {
  const idle = { data: undefined, isPending: false, isError: false, error: null, refetch: vi.fn(), isFetching: false }
  return {
    useLedgerMeta: () => idle,
    useLedgerSignals: () => ({ ...idle, hasNextPage: false, fetchNextPage: vi.fn() }),
    useLedgerSummary: () => ({ ...idle, data: { groups: [] } }),
  }
})

import { LedgerView } from '@/components/lab/ledger/LedgerView'

describe('Rapor → Sinyal filters', () => {
  it('changing "Dicek setelah" stays on the tab and keeps the other filters', () => {
    render(<LedgerView />)
    fireEvent.click(screen.getByRole('button', { name: '3 hari' }))
    expect(nav.replace).toHaveBeenCalledWith('/rapor?tab=sinyal&type=tier_c&split=1&h=3d', { scroll: false })
  })
})
