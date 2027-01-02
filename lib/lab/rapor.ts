/**
 * /rapor URL state (pure): `?tab=minggu|paper|sinyal` and, inside Paper, `&view=jurnal`.
 *
 * One page since 2 Jan 2027, replacing Laporan mingguan (/lab/report), Paper berjalan
 * (/lab/arena + /journal) and Rekam jejak sinyal (/lab/signals). The old addresses redirect
 * here (next.config.ts) and every tab keeps its own filters in the same query string:
 * ?week (Minggu ini), ?highlight / ?basket / ?account_id (Paper), ?type / ?source / ?h… (Sinyal).
 */
export const RAPOR_PATH = '/rapor'

export const RAPOR_TABS = ['minggu', 'paper', 'sinyal'] as const
export type RaporTab = (typeof RAPOR_TABS)[number]

/** Everyone reads the weekly report; the other tabs use admin-only endpoints (the backend enforces it). */
const ADMIN_TABS: readonly RaporTab[] = ['paper', 'sinyal']
export const isAdminRaporTab = (t: RaporTab): boolean => ADMIN_TABS.includes(t)

/** Views inside the Paper tab. */
export type PaperView = 'klasemen' | 'jurnal'

const clean = (v: string | null | undefined) => (v ?? '').trim().toLowerCase()

/** Unknown or missing → Minggu ini (CEO, 2 Jan 2027). */
export function parseRaporTab(v: string | null | undefined): RaporTab {
  const t = clean(v)
  return (RAPOR_TABS as readonly string[]).includes(t) ? (t as RaporTab) : 'minggu'
}

export function parsePaperView(v: string | null | undefined): PaperView {
  return clean(v) === 'jurnal' ? 'jurnal' : 'klasemen'
}

/**
 * Link to a tab plus that tab's own filters (an object, or a ready query string).
 * Empty values are left out; the default tab stays out of the URL.
 */
export function raporHref(tab: RaporTab = 'minggu', params: Record<string, string | number | null | undefined> | string = {}): string {
  const qs = new URLSearchParams()
  if (tab !== 'minggu') qs.set('tab', tab)
  const entries = typeof params === 'string' ? [...new URLSearchParams(params)] : Object.entries(params)
  for (const [k, v] of entries) {
    if (k !== 'tab' && v !== null && v !== undefined && v !== '') qs.set(k, String(v))
  }
  const s = qs.toString()
  return s ? `${RAPOR_PATH}?${s}` : RAPOR_PATH
}

/** Paper → Jurnal transaksi, optionally for one simulated account. */
export const jurnalHref = (accountId?: string | number | null): string => raporHref('paper', { view: 'jurnal', account_id: accountId })

/** A /rapor link that opens an admin-only tab (the weekly report hides those from team members). */
export function isAdminRaporHref(href: string): boolean {
  const [path, query = ''] = href.split('#')[0].split('?')
  return path === RAPOR_PATH && isAdminRaporTab(parseRaporTab(new URLSearchParams(query).get('tab')))
}
