import { describe, expect, it } from 'vitest'
import {
  HUB_TABS,
  NAV_CLUSTERS,
  activeNavItem,
  hubForPath,
  isNavItemActive,
  isReadableByAll,
  navForRole,
  navItemsForRole,
} from './nav'

describe('menu v3 (grouped by question, CEO 27 Des 2026)', () => {
  it('admin sees 13 items, other accounts 7', () => {
    expect(navItemsForRole(true)).toHaveLength(13)
    expect(navItemsForRole(false)).toHaveLength(7)
  })

  it('non-admin menu = Hari ini + 3 Pasar + Chart + Laporan + Saldo', () => {
    expect(navItemsForRole(false).map((i) => i.href)).toEqual([
      '/beranda',
      '/news',
      '/whales',
      '/koin',
      '/chart',
      '/lab/report',
      '/balance',
    ])
  })

  it('groups follow the question order and Pasar follows the trader funnel', () => {
    expect(NAV_CLUSTERS.map((c) => c.label)).toEqual(['', 'Pasar', 'Chart & Strategi', 'Rapor', 'Akun'])
    expect(NAV_CLUSTERS[1].sections[0].items.map((i) => i.href)).toEqual(['/news', '/whales', '/koin'])
  })

  it('Chart & Strategi follows the work flow, Rapor holds the proof pages, Saldo is LIVE', () => {
    const { clusters } = navForRole(true)
    const label = (id: string) => clusters.find((c) => c.id === id)!.sections.flatMap((s) => s.items.map((i) => i.label))
    expect(label('strategi')).toEqual(['Chart', 'Uji strategi', 'Hasil uji', 'Preset'])
    expect(label('rapor')).toEqual(['Paper berjalan', 'Rekam jejak sinyal', 'Laporan mingguan'])
    expect(clusters.find((c) => c.id === 'akun')!.sections[0].mode).toBe('live')
  })

  it('every menu item states the question its page answers', () => {
    for (const i of navItemsForRole(true)) expect(i.question, i.href).toMatch(/\?|\.$/)
  })

  it('no duplicate hrefs, no Universal / Screener / old Lab / settings / webhook pages in the menu', () => {
    const hrefs = navItemsForRole(true).map((i) => i.href)
    expect(new Set(hrefs).size).toBe(hrefs.length)
    for (const old of ['/screener', '/lab/universal', '/lab/outlook', '/lab/strength', '/lab/live-check', '/settings', '/webhook']) {
      expect(hrefs).not.toContain(old)
    }
  })

  it('marks the right item active for sub pages', () => {
    expect(activeNavItem('/lab/runs/12')?.label).toBe('Hasil uji')
    expect(activeNavItem('/lab/compare')?.label).toBe('Hasil uji')
    expect(activeNavItem('/lab/scan')?.label).toBe('Uji strategi')
    expect(activeNavItem('/lab')?.label).toBe('Uji strategi')
    expect(activeNavItem('/journal')?.label).toBe('Paper berjalan')
    expect(activeNavItem('/koin/ETH')?.label).toBe('Peluang koin')
    expect(activeNavItem('/beranda')?.label).toBe('Hari ini')
    expect(activeNavItem('/webhook')).toBeNull()
    expect(activeNavItem('/studio')?.label).toBe('Chart')
    expect(activeNavItem('/studio', false)?.label).toBe('Chart')
    expect(isNavItemActive({ href: '/lab', exact: true }, '/lab/presets')).toBe(false)
  })

  it('hubs have max 3 tabs and own their paths', () => {
    for (const tabs of Object.values(HUB_TABS)) expect(tabs.length).toBeLessThanOrEqual(3)
    expect(hubForPath('/lab/scan')).toBe('uji')
    expect(hubForPath('/lab/leaderboard')).toBe('hasil')
    expect(hubForPath('/lab/runs/7')).toBe('hasil')
    expect(hubForPath('/journal')).toBe('paper')
    expect(hubForPath('/lab/presets')).toBeNull()
    expect(hubForPath('/studio')).toBeNull()
  })

  it('Laporan is readable by every logged-in account, other Lab pages are not', () => {
    expect(isReadableByAll('/lab/report')).toBe(true)
    expect(isReadableByAll('/lab/report/print')).toBe(true)
    expect(isReadableByAll('/lab')).toBe(false)
    expect(isReadableByAll('/lab/reports')).toBe(false)
  })

  it('Chart (with the ex Studio strategi tabs) is for every member and leads Chart & Strategi; no Studio item left', () => {
    const chart = navItemsForRole(false).find((i) => i.href === '/chart')
    expect(chart?.access ?? 'all').toBe('all')
    expect(chart?.label).toBe('Chart')
    expect(chart?.hint).toBe('Candle live, gambar, indikator & uji strategi cepat')
    expect(chart?.question).toBe('Harga koin ini sedang di mana, dan strategi ini memberi sinyal di mana?')
    expect(NAV_CLUSTERS.find((c) => c.id === 'strategi')?.sections[0].items[0].href).toBe('/chart')
    expect(navItemsForRole(true).some((i) => i.href === '/studio' || i.label === 'Studio strategi')).toBe(false)
  })
})
