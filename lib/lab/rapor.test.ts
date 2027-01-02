import { describe, expect, it } from 'vitest'
import { isAdminRaporHref, isAdminRaporTab, jurnalHref, parsePaperView, parseRaporTab, raporHref } from './rapor'

describe('Rapor URL state', () => {
  it('opens on Minggu ini unless the URL names a tab', () => {
    expect([null, '', 'x', 'minggu'].map(parseRaporTab)).toEqual(['minggu', 'minggu', 'minggu', 'minggu'])
    expect(['paper', ' Sinyal '].map(parseRaporTab)).toEqual(['paper', 'sinyal'])
    expect([null, 'jurnal', 'JURNAL', 'x'].map(parsePaperView)).toEqual(['klasemen', 'jurnal', 'jurnal', 'klasemen'])
  })

  it('only the weekly report is open to every member', () => {
    expect((['minggu', 'paper', 'sinyal'] as const).map(isAdminRaporTab)).toEqual([false, true, true])
  })

  it('builds links that keep each tab’s own filters', () => {
    expect(raporHref()).toBe('/rapor')
    expect(raporHref('minggu', { week: '2026-12-21' })).toBe('/rapor?week=2026-12-21')
    expect(raporHref('minggu', { week: null })).toBe('/rapor')
    expect(raporHref('paper', { highlight: 5 })).toBe('/rapor?tab=paper&highlight=5')
    expect(raporHref('paper', { highlight: undefined })).toBe('/rapor?tab=paper')
    // a ready query string (the Sinyal filters) keeps the tab; a stray ?tab= in it cannot win
    expect(raporHref('sinyal', 'type=tier_c&split=1&h=3d')).toBe('/rapor?tab=sinyal&type=tier_c&split=1&h=3d')
    expect(raporHref('sinyal', '')).toBe('/rapor?tab=sinyal')
    expect(raporHref('sinyal', 'tab=paper')).toBe('/rapor?tab=sinyal')
  })

  it('links to the journal, optionally for one account', () => {
    expect(jurnalHref()).toBe('/rapor?tab=paper&view=jurnal')
    expect(jurnalHref(107)).toBe('/rapor?tab=paper&view=jurnal&account_id=107')
  })

  it('knows which Rapor links need an admin', () => {
    expect(['/rapor?tab=paper', '/rapor?highlight=3&tab=paper#klasemen', '/rapor?tab=sinyal&type=a'].map(isAdminRaporHref)).toEqual([true, true, true])
    expect(['/rapor', '/rapor?week=2026-12-21', '/rapor?tab=x', '/koin?tab=paper', '/raporx?tab=paper'].map(isAdminRaporHref)).toEqual([false, false, false, false, false])
  })
})
