'use client'

import dynamic from 'next/dynamic'
import { useSearchParams } from 'next/navigation'
import { RefreshCw, ShieldAlert, TriangleAlert } from 'lucide-react'
import { WeeklyReportView } from '@/components/lab/report/WeeklyReportView'
import { PAPER_HELP } from '@/components/lab/arena/paper-help'
import { useAdminCheck } from '@/components/shell/AppShell'
import { HubTabs } from '@/components/shell/HubTabs'
import { PageHeader, type PageHelpContent } from '@/components/shell/page'
import { ErrorState, LoadingState } from '@/components/shell/states'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusPill } from '@/components/ui/status-pill'
import { isAdminRaporTab, parsePaperView, parseRaporTab, type PaperView, type RaporTab } from '@/lib/lab/rapor'

// Admin-only tabs (charts, big tables) load when opened, so the weekly report stays light.
const loading = () => <LoadingState rows={8} />
const ArenaView = dynamic(() => import('@/components/lab/arena/ArenaView').then((m) => m.ArenaView), { loading })
const JournalView = dynamic(() => import('@/components/journal/JournalView').then((m) => m.JournalView), { loading })
const LedgerView = dynamic(() => import('@/components/lab/ledger/LedgerView').then((m) => m.LedgerView), { loading })

const TAB_NAME: Record<RaporTab, string> = { minggu: 'Minggu ini', paper: 'Paper', sinyal: 'Sinyal' }

const DESCRIPTION: Record<'minggu' | 'sinyal' | PaperView, string> = {
  minggu: 'Laporan mingguan: tiga hal terpenting dulu, lalu hasil paper, sinyal, dan bot live.',
  klasemen: 'Kalau dijalankan sekarang tanpa uang asli, untung atau rugi? Hasil tiap preset di akun simulasi.',
  jurnal: 'Setiap transaksi di akun simulasi, terbaru di atas, dengan hasil bersih dan catatan.',
  sinyal: 'Sinyal mana yang benar setelah harganya berjalan, dan mana yang cuma kebetulan.',
}

const HELP: Record<RaporTab, PageHelpContent> = {
  minggu: {
    apaIni:
      'Rangkuman satu minggu dari data nyata: paper, bot live, kualitas eksekusi, rekam jejak sinyal, aktivitas Lab dan kesehatan sistem.',
    caraPakai: [
      'Halaman dibuka di laporan final terbaru: angkanya dibekukan tiap Senin 07:30 WIB dan tidak berubah lagi.',
      'Pilih minggu berjalan untuk angka sementara (dihitung saat dibuka, masih bisa berubah).',
      'Tombol "Simpan PDF" mencetak laporan ini lewat dialog cetak browser.',
    ],
    istilah: ['weekly_findings', 'report_final', 'report_week', 'paper', 'live', 'slippage_bps'],
  },
  paper: PAPER_HELP,
  sinyal: {
    apaIni:
      'Setiap sinyal dari screener, pantauan Lab dan webhook TradingView dicatat otomatis, lalu dicek apakah arahnya benar 4 jam, 1 hari, 3 hari dan 7 hari kemudian.',
    caraPakai: [
      'Baca jawaban di atas dulu: jenis sinyal yang terbukti, yang negatif, dan yang belum bisa dibedakan dari kebetulan.',
      'Ganti "Dicek setelah" untuk melihat jangka waktu lain. Ketuk satu jenis sinyal untuk melihat sinyal-sinyalnya.',
      'Filter tersimpan di alamat halaman, jadi tampilan yang sama bisa dibagikan lewat tautan.',
    ],
    istilah: ['ledger', 'hit_rate', 'horizon', 'mean_move', 'vs_btc', 'uncertainty_range', 'terbukti', 'belum_cukup_data'],
  },
}

/** The admin check failed (network/server): say why the tabs are missing, with a retry. */
function TabsUnavailable({ onRetry }: { onRetry: () => void }) {
  return (
    <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground print:hidden">
      <span className="inline-flex items-start gap-2">
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden="true" />
        Akses admin belum bisa dicek, jadi tab Paper dan Sinyal belum ditampilkan.
      </span>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex cursor-pointer items-center gap-1 rounded font-semibold text-info hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
        Coba lagi
      </button>
    </p>
  )
}

function PaperTab({ view, accountId }: { view: PaperView; accountId: string }) {
  return (
    <div className="space-y-6">
      <HubTabs hub="paper" size="sm" value={view} label="Tampilan Paper" />
      {/* keyed: a link to another account's journal starts with that account's filter */}
      {view === 'jurnal' ? <JournalView key={accountId} /> : <ArenaView />}
    </div>
  )
}

/**
 * Rapor: one page for "are our strategies and signals proven?" (CEO, 2 Jan 2027). Tabs in the
 * URL (lib/lab/rapor.ts): Minggu ini = the weekly report, readable by every member (CEO decision
 * K1); Paper (Klasemen · Jurnal transaksi) and Sinyal = admin only, like the pages they replace.
 * Members see no tabs; a link to an admin tab shows them the weekly report with one line saying
 * so. Each tab is the old page's view, unchanged, with its own filters in the same query string.
 * Needs a Suspense boundary (useSearchParams).
 */
export function RaporView() {
  const params = useSearchParams()
  const { isAdmin, adminCheck, retry } = useAdminCheck()
  const wanted = parseRaporTab(params.get('tab'))
  const tab: RaporTab = isAdminRaporTab(wanted) && adminCheck === 'member' ? 'minggu' : wanted
  const view = parsePaperView(params.get('view'))
  const waiting = isAdminRaporTab(tab) && !isAdmin

  return (
    <>
      <PageHeader
        title="Rapor"
        status={tab === 'paper' ? <StatusPill kind="paper" /> : undefined}
        description={DESCRIPTION[tab === 'paper' ? view : tab]}
        help={HELP[tab]}
        helpId={`/rapor:${tab}`}
        // The PDF starts at the report's own title ("Laporan mingguan · 21–28 Des 2026").
        className={tab === 'minggu' ? 'print:hidden' : undefined}
      >
        {isAdmin ? (
          <HubTabs hub="rapor" value={tab} label="Tab Rapor" />
        ) : adminCheck === 'loading' ? (
          <Skeleton className="h-12 w-full rounded-full sm:w-96" />
        ) : adminCheck === 'error' && !waiting ? (
          <TabsUnavailable onRetry={retry} />
        ) : null}
      </PageHeader>

      {wanted !== tab && (
        <p role="status" className="flex items-start gap-3 rounded-2xl border border-dashed px-5 py-4 text-[15px] text-muted-foreground print:hidden">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-warn" aria-hidden="true" />
          Tab {TAB_NAME[wanted]} khusus admin. Di bawah ini laporan mingguan yang bisa kamu baca.
        </p>
      )}

      {waiting ? (
        adminCheck === 'error' ? (
          <ErrorState
            title="Akses belum bisa dicek"
            message="Server tidak menjawab saat mengecek akses tab ini. Cek koneksi kamu, lalu coba lagi."
            onRetry={retry}
          />
        ) : (
          <LoadingState rows={8} />
        )
      ) : tab === 'paper' ? (
        <PaperTab view={view} accountId={params.get('account_id') ?? ''} />
      ) : tab === 'sinyal' ? (
        <LedgerView />
      ) : (
        <WeeklyReportView />
      )}
    </>
  )
}
