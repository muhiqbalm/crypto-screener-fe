import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

/** Rapor: the weekly report, Paper (Klasemen · Jurnal transaksi) and Sinyal as tabs of one page. */

const nav = vi.hoisted(() => ({ search: '' }))
const admin = vi.hoisted(() => ({ check: 'admin' as 'admin' | 'member' | 'loading' | 'error', retry: vi.fn() }))

vi.mock('next/navigation', () => ({
  usePathname: () => '/rapor',
  useSearchParams: () => new URLSearchParams(nav.search),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))
vi.mock('@/components/shell/AppShell', () => ({
  useAdminCheck: () => ({ isAdmin: admin.check === 'admin', adminCheck: admin.check, retry: admin.retry }),
}))
vi.mock('@/components/lab/report/WeeklyReportView', () => ({ WeeklyReportView: () => <div data-testid="minggu" /> }))
vi.mock('@/components/lab/arena/ArenaView', () => ({ ArenaView: () => <div data-testid="klasemen" /> }))
vi.mock('@/components/journal/JournalView', () => ({ JournalView: () => <div data-testid="jurnal" /> }))
vi.mock('@/components/lab/ledger/LedgerView', () => ({ LedgerView: () => <div data-testid="sinyal" /> }))

import { RaporView } from './RaporView'

const open = (search: string, check: typeof admin.check = 'admin') => {
  nav.search = search
  admin.check = check
  return render(<RaporView />)
}
/** Tab names of one strip (phone + desktop variants render the same links). */
const tabs = (label: string) => [...new Set(Array.from(screen.queryByRole('navigation', { name: label })?.querySelectorAll('a') ?? []).map((a) => a.textContent))]
const current = (label: string) => screen.getByRole('navigation', { name: label }).querySelector('[aria-current="page"]')?.textContent

beforeEach(() => {
  localStorage.clear()
  admin.retry.mockClear()
})

describe('Rapor for admins', () => {
  it('opens on the weekly report with three tabs and the page question', () => {
    open('')
    expect(screen.getByRole('heading', { level: 1, name: 'Rapor' })).toBeInTheDocument()
    expect(screen.getByText('Strategi dan sinyal kita terbukti atau tidak?', { exact: false })).toBeInTheDocument()
    expect(tabs('Tab Rapor')).toEqual(['Minggu ini', 'Paper', 'Sinyal'])
    expect(current('Tab Rapor')).toBe('Minggu ini')
    expect(screen.getByTestId('minggu')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Tampilan Paper' })).toBeNull()
    expect(screen.queryByText('PAPER')).toBeNull()
  })

  it('Paper: Klasemen first, marked PAPER, with a button to the journal', async () => {
    open('tab=paper&highlight=5')
    expect(await screen.findByTestId('klasemen')).toBeInTheDocument()
    expect(current('Tab Rapor')).toBe('Paper')
    expect(tabs('Tampilan Paper')).toEqual(['Klasemen', 'Jurnal transaksi'])
    expect(current('Tampilan Paper')).toBe('Klasemen')
    expect(screen.getByText('PAPER')).toBeInTheDocument()
    expect(screen.queryByTestId('minggu')).toBeNull()
  })

  it('Paper → Jurnal transaksi (?view=jurnal)', async () => {
    open('tab=paper&view=jurnal&account_id=107')
    expect(await screen.findByTestId('jurnal')).toBeInTheDocument()
    expect(current('Tab Rapor')).toBe('Paper')
    expect(current('Tampilan Paper')).toBe('Jurnal transaksi')
    expect(screen.queryByTestId('klasemen')).toBeNull()
  })

  it('Sinyal keeps its own filters in the URL', async () => {
    open('tab=sinyal&type=tier_c&split=1')
    expect(await screen.findByTestId('sinyal')).toBeInTheDocument()
    expect(current('Tab Rapor')).toBe('Sinyal')
    expect(screen.queryByRole('navigation', { name: 'Tampilan Paper' })).toBeNull()
  })
})

describe('Rapor for members', () => {
  it('is the weekly report without tabs', () => {
    open('', 'member')
    expect(screen.getByTestId('minggu')).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Tab Rapor' })).toBeNull()
    expect(screen.queryByText(/khusus admin/)).toBeNull()
  })

  it.each([['paper', 'Paper'], ['sinyal', 'Sinyal']])('a link to ?tab=%s shows the weekly report and says why', (tab, name) => {
    open(`tab=${tab}`, 'member')
    expect(screen.getByTestId('minggu')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(`Tab ${name} khusus admin.`)
    expect(screen.queryByTestId('klasemen')).toBeNull()
    expect(screen.queryByTestId('sinyal')).toBeNull()
  })
})

describe('Rapor while access is unknown', () => {
  it('waits for the admin check before opening an admin tab (no flash of the wrong tab)', () => {
    open('tab=paper', 'loading')
    expect(screen.queryByTestId('minggu')).toBeNull()
    expect(screen.queryByTestId('klasemen')).toBeNull()
    expect(screen.queryByText(/khusus admin/)).toBeNull()
  })

  it('a failed check is not "not an admin": it says so and can be retried', () => {
    open('tab=sinyal', 'error')
    expect(screen.getByRole('alert')).toHaveTextContent('Akses belum bisa dicek')
    fireEvent.click(screen.getByRole('button', { name: 'Coba lagi' }))
    expect(admin.retry).toHaveBeenCalledTimes(1)
  })

  it('the weekly report stays readable when the check failed; the missing tabs are explained', () => {
    open('', 'error')
    expect(screen.getByTestId('minggu')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('tab Paper dan Sinyal belum ditampilkan')
    fireEvent.click(screen.getByRole('button', { name: 'Coba lagi' }))
    expect(admin.retry).toHaveBeenCalledTimes(1)
  })
})
