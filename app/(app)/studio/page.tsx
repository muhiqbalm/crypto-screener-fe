import { Suspense } from 'react'
import { TriangleAlert } from 'lucide-react'
import { LabHeader } from '@/components/lab/LabHeader'
import { StudioView } from '@/components/studio/StudioView'
import { PageContainer } from '@/components/shell/page'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusPill } from '@/components/ui/status-pill'

export const metadata = {
  title: 'Studio strategi',
  description: 'Uji cepat strategi ala TradingView: Order Block, FVG, BOS, Supertrend dan lainnya, di koin perpetual Binance mana pun.',
}

export default function StudioPage() {
  return (
    <PageContainer width="wide">
      <LabHeader
        title="Studio strategi"
        subtitle="Coba ide strategi di chart, lihat hasil uji cepatnya, lalu cari koin yang sedang memberi sinyal."
        status={<StatusPill kind="riset" label="RISET · uji cepat" />}
        hub={null}
        help={{
          apaIni:
            'Tempat coba-coba strategi seperti di TradingView: pilih koin perpetual Binance mana pun, pakai preset (Order Block, FVG, BOS, Supertrend, dll.) atau racik sendiri dari blok, lalu lihat sinyal, zona dan hasil uji cepatnya di chart. Tidak pernah mengirim order dan tidak menyentuh bot live.',
          caraPakai: [
            'Pilih koin, timeframe dan preset. Ubah syarat masuk, filter, SL/TP dan biaya di panel Racik strategi.',
            'Klik Jalankan. Klik satu trade di daftar untuk melompat ke candle-nya di chart.',
            'Pakai alat gambar di kiri chart untuk menarik garis, kotak atau Fibonacci; gambarmu tersimpan di browser ini per koin dan timeframe.',
            'Di tab Scan koin, jalankan strategi yang sama di banyak koin dan cari yang sedang memberi sinyal.',
          ],
          istilah: ['backtest', 'profit_factor', 'win_rate', 'max_drawdown', 'atr', 'data_snooping'],
        }}
      />
      <div role="note" className="flex items-start gap-3 rounded-3xl border border-warn/40 bg-warn/10 px-5 py-4 text-base">
        <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0 text-warn" aria-hidden="true" />
        <p>
          <span className="font-semibold">Uji cepat, belum divalidasi.</span> Untuk keputusan, uji lagi di Uji strategi.
        </p>
      </div>
      <Suspense fallback={<Skeleton className="h-[540px] w-full rounded-3xl" />}>
        <StudioView />
      </Suspense>
    </PageContainer>
  )
}
