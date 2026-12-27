import {
  Activity,
  BookOpen,
  Bookmark,
  CandlestickChart,
  ClipboardList,
  Compass,
  FileText,
  FlaskConical,
  Grid3x3,
  House,
  ListChecks,
  Newspaper,
  PlayCircle,
  Radar,
  Scale,
  Trophy,
  Wallet,
  History,
  Table2,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react'
import { coinOf } from '@/lib/utils/format'

/**
 * Single source of truth for app navigation (sidebar, mobile drawer, hub
 * sub-tabs). Menu v3 (CEO, 27 Des 2026): grouped by the question a trader asks,
 * not by the tool that answers it.
 *
 *   Hari ini           Hari ini (Beranda) · Status bot
 *   PASAR              Sentimen & berita → Arus besar → Peluang koin
 *   CHART & STRATEGI   Chart (incl. the old Studio strategi) → Uji strategi → Hasil uji → Preset
 *   RAPOR              Paper berjalan · Rekam jejak sinyal · Laporan mingguan
 *   AKUN               Saldo & posisi [LIVE]
 *   USER HUB           (components/shell/UserHub.tsx): Akun & koneksi, where the
 *                      webhook settings live; the alert log (/webhook) is linked there.
 *
 * Every item carries `question`: the one question its page answers, printed on
 * the page as "Halaman ini menjawab: …" (components/shell/PageQuestion.tsx).
 *
 * Admin sees 13 items, everyone else 7. Chart is for every logged-in member: its
 * Strategi / Cari koin tabs (ex Studio strategi, merged 27 Des 2026; /studio
 * redirects to /chart?tab=strategi) use the Studio API, open to all
 * (KONTRAK-STUDIO.md); its Lab tab is admin only. Laporan mingguan is readable
 * by all (CEO decision K1). `access` is a UI hint only: the backend enforces
 * every permission.
 */

export type NavAccess = 'all' | 'admin'

export interface NavItem {
  href: string
  label: string
  /** One-line hint, shown under the label in the mobile drawer and as tooltip. */
  hint?: string
  /** The question this page answers, shown on the page ("Halaman ini menjawab: …"). */
  question?: string
  icon: LucideIcon
  /**
   * Extra path prefixes that should mark this item active
   * (e.g. /lab/runs/123 belongs to "Hasil uji").
   */
  activePrefixes?: string[]
  /** Match the href exactly instead of as a prefix. */
  exact?: boolean
  /** Who sees this item in the menu. Default 'all'. */
  access?: NavAccess
}

export interface NavSection {
  id: string
  /** Sub-group title inside a cluster; omitted for single-section clusters. */
  label?: string
  /** LIVE (real money) or PAPER (simulation) pill next to the title. */
  mode?: 'live' | 'paper'
  items: NavItem[]
}

export interface NavCluster {
  id: 'hari-ini' | 'pasar' | 'strategi' | 'rapor' | 'akun'
  /** Cluster title; empty for the "Hari ini" group that sits under the home item. */
  label: string
  sections: NavSection[]
}

export const HOME_ITEM: NavItem = {
  href: '/beranda',
  label: 'Hari ini',
  hint: 'Ringkasan hari ini: pasar, sinyal, bot & paper',
  question: 'Ada apa hari ini: pasar, sinyal, bot, dan paper?',
  icon: House,
  exact: true,
}

export const NAV_CLUSTERS: NavCluster[] = [
  {
    id: 'hari-ini',
    label: '',
    sections: [
      {
        id: 'hari-ini',
        items: [
          {
            href: '/bot',
            label: 'Status bot',
            hint: 'Bot live aman? Sinyal vs eksekusi',
            question: 'Bot live aman? Sinyal sampai dan tereksekusi dengan benar?',
            icon: Activity,
            access: 'admin',
          },
        ],
      },
    ],
  },
  {
    id: 'pasar',
    label: 'Pasar',
    sections: [
      {
        id: 'pasar',
        items: [
          {
            href: '/news',
            label: 'Sentimen & berita',
            hint: 'Takut–serakah & judul berita kripto',
            question: 'Pasar sedang takut atau serakah, dan ada berita apa?',
            icon: Newspaper,
          },
          {
            href: '/whales',
            label: 'Arus besar',
            hint: 'Whale: trader besar & transaksi besar',
            question: 'Trader besar sedang beli atau jual apa?',
            icon: Radar,
          },
          {
            href: '/koin',
            label: 'Peluang koin',
            hint: 'Koin mana yang layak dilihat, ke arah mana',
            question: 'Koin mana yang layak dilihat, dan ke arah mana?',
            icon: Compass,
          },
        ],
      },
    ],
  },
  {
    id: 'strategi',
    label: 'Chart & Strategi',
    sections: [
      {
        id: 'strategi',
        items: [
          // Chart + quick strategy tester (ex Studio strategi) for every logged-in
          // member (KONTRAK-STUDIO.md: Studio routes use lab_user auth).
          {
            href: '/chart',
            label: 'Chart',
            hint: 'Candle live, gambar, indikator & uji strategi cepat',
            question: 'Harga koin ini sedang di mana, dan strategi ini memberi sinyal di mana?',
            icon: CandlestickChart,
            activePrefixes: ['/studio'],
          },
          {
            href: '/lab',
            label: 'Uji strategi',
            hint: 'Uji ide di satu atau banyak koin',
            question: 'Kalau strategi ini dipakai di masa lalu, untung atau rugi?',
            icon: FlaskConical,
            exact: true,
            activePrefixes: ['/lab/scan'],
            access: 'admin',
          },
          {
            href: '/lab/hasil',
            label: 'Hasil uji',
            hint: 'Riwayat, peringkat & perbandingan uji',
            question: 'Dari semua uji, mana yang paling bagus?',
            icon: ClipboardList,
            activePrefixes: ['/lab/leaderboard', '/lab/compare', '/lab/runs', '/lab/universal'],
            access: 'admin',
          },
          {
            href: '/lab/presets',
            label: 'Preset',
            hint: 'Setting tersimpan per koin × timeframe',
            question: 'Setting strategi mana yang kita simpan untuk tiap koin?',
            icon: Bookmark,
            access: 'admin',
          },
        ],
      },
    ],
  },
  {
    id: 'rapor',
    label: 'Rapor',
    sections: [
      {
        id: 'rapor',
        items: [
          {
            href: '/lab/arena',
            label: 'Paper berjalan',
            hint: 'Semua preset simulasi & jurnal',
            question: 'Kalau dijalankan sekarang tanpa uang asli, untung atau rugi?',
            icon: PlayCircle,
            activePrefixes: ['/journal'],
            access: 'admin',
          },
          {
            href: '/lab/signals',
            label: 'Rekam jejak sinyal',
            hint: 'Sinyal mana yang terbukti',
            question: 'Sinyal mana yang terbukti benar setelah harganya berjalan?',
            icon: ListChecks,
            access: 'admin',
          },
          // Readable by every logged-in account (CEO decision K1), so it is in
          // everyone's menu; actions inside stay admin-only in the backend.
          {
            href: '/lab/report',
            label: 'Laporan mingguan',
            hint: 'Ringkasan minggu: paper, sinyal, bot',
            question: 'Minggu ini bagaimana hasil paper, sinyal, dan bot?',
            icon: FileText,
          },
        ],
      },
    ],
  },
  {
    id: 'akun',
    label: 'Akun',
    sections: [
      {
        id: 'uang-asli',
        label: 'Uang asli',
        mode: 'live',
        items: [
          {
            href: '/balance',
            label: 'Saldo & posisi',
            hint: 'Saldo & posisi di exchange',
            question: 'Berapa saldo dan posisi yang sedang terbuka di exchange?',
            icon: Wallet,
          },
        ],
      },
    ],
  },
]

function visible(item: NavItem, isAdmin: boolean): boolean {
  return (item.access ?? 'all') === 'all' || isAdmin
}

/** Menu for a role: Hari ini + clusters with hidden items and empty groups removed. */
export function navForRole(isAdmin: boolean): { home: NavItem; clusters: NavCluster[] } {
  const clusters = NAV_CLUSTERS.map((c) => ({
    ...c,
    sections: c.sections
      .map((s) => ({ ...s, items: s.items.filter((i) => visible(i, isAdmin)) }))
      .filter((s) => s.items.length > 0),
  })).filter((c) => c.sections.length > 0)
  return { home: HOME_ITEM, clusters }
}

/** Every menu item a role sees, Hari ini first (admin 13, others 7). */
export function navItemsForRole(isAdmin: boolean): NavItem[] {
  const { home, clusters } = navForRole(isAdmin)
  return [home, ...clusters.flatMap((c) => c.sections.flatMap((s) => s.items))]
}

export function isNavItemActive(item: Pick<NavItem, 'href' | 'exact' | 'activePrefixes'>, pathname: string): boolean {
  const href = item.href.split(/[?#]/)[0]
  if (item.exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`)) {
    return true
  }
  return (item.activePrefixes ?? []).some((p) => pathname === p || pathname.startsWith(`${p}/`))
}

/** The menu item that owns a path (for titles / breadcrumbs), or null. */
export function activeNavItem(pathname: string, isAdmin = true): NavItem | null {
  return navItemsForRole(isAdmin).find((i) => isNavItemActive(i, pathname)) ?? null
}

/** Link to a coin's page (Peluang koin): "ETHUSDT" / "ETH/USDT:USDT" / "ETH" → "/koin/ETH". */
export function coinHref(symbol: string): string {
  return `/koin/${encodeURIComponent(coinOf(symbol))}`
}

/**
 * Lab paths every logged-in user may READ (CEO decision K1). The Lab gate lets
 * these through; actions on them stay admin-only in the backend.
 */
export const LAB_READ_ALL_PREFIXES = ['/lab/report'] as const

export function isReadableByAll(pathname: string): boolean {
  return LAB_READ_ALL_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))
}

// ── Hub sub-tabs (max 3 per page) ──────────────────────────────────────────

export interface HubTab {
  href: string
  label: string
  icon?: LucideIcon
  hint?: string
  exact?: boolean
  activePrefixes?: string[]
  /** For query-string views (/koin?view=…): the page passes the active `value` to HubTabs. */
  value?: string
}

export const HUB_TABS = {
  /** Uji strategi: Satu koin · Banyak koin */
  uji: [
    { href: '/lab', label: 'Satu koin', icon: FlaskConical, exact: true },
    { href: '/lab/scan', label: 'Banyak koin', icon: Grid3x3 },
  ],
  /** Hasil uji: Riwayat · Peringkat · Bandingkan */
  hasil: [
    { href: '/lab/hasil', label: 'Riwayat', icon: History, activePrefixes: ['/lab/runs'] },
    { href: '/lab/leaderboard', label: 'Peringkat', icon: Trophy },
    { href: '/lab/compare', label: 'Bandingkan', icon: Scale },
  ],
  /** Paper berjalan: Klasemen · Jurnal */
  paper: [
    { href: '/lab/arena', label: 'Klasemen', icon: PlayCircle },
    { href: '/journal', label: 'Jurnal', icon: BookOpen },
  ],
  /** Peluang koin views (query string): Outlook · Terkuat · Tabel faktor */
  koin: [
    { href: '/koin', label: 'Outlook', icon: Compass, value: 'outlook' },
    { href: '/koin?view=terkuat', label: 'Terkuat', icon: TrendingUp, value: 'terkuat' },
    { href: '/koin?view=faktor', label: 'Tabel faktor', icon: Table2, value: 'faktor' },
  ],
} as const satisfies Record<string, readonly HubTab[]>

export type HubId = keyof typeof HUB_TABS

/** Route-based hub (uji / hasil / paper) that owns a path, or null. Query-string hubs are never returned. */
export function hubForPath(pathname: string): HubId | null {
  for (const id of ['uji', 'hasil', 'paper'] as const) {
    if (HUB_TABS[id].some((t) => isNavItemActive(t, pathname))) return id
  }
  return null
}
