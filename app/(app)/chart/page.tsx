import { Suspense } from 'react'
import { CandlestickChart } from 'lucide-react'
import { ChartContainer } from '@/components/chart/ChartContainer'
import { PageContainer, PageHeader } from '@/components/shell/page'
import { Skeleton } from '@/components/ui/skeleton'

export const metadata = {
  title: 'Chart',
  description:
    'Chart ala TradingView: candle Binance perpetual (USDT) real-time, semua koin, alat gambar, indikator, uji strategi cepat dan cari koin bersinyal, waktu WIB.',
}

export default function ChartPage() {
  return (
    <PageContainer width="wide" className="space-y-4">
      <PageHeader
        eyebrow="Chart & Strategi"
        eyebrowIcon={CandlestickChart}
        title="Chart"
        description="Candle perpetual Binance real-time · gambar & indikator · uji strategi cepat · waktu WIB."
        help={{
          apaIni:
            'Satu chart untuk semuanya: harga kontrak perpetual Binance real-time, garis gambarmu, indikator, dan uji cepat strategi (Order Block, FVG, BOS, Supertrend, dll.) di koin mana pun. Admin juga punya tab Lab untuk simulasi preset dan paper. Tidak ada yang mengirim order sungguhan dan bot live tidak disentuh.',
          caraPakai: [
            'Cari koin di kotak cari dan pilih timeframe. Bintang menambah koin ke baris favorit. Koin, timeframe dan tab tersimpan di alamat halaman, jadi bisa dibagikan.',
            'Alat gambar ada di kiri chart: garis tren, garis horizontal, kotak, Fibonacci. Esc batal, Delete hapus, Ctrl/Cmd+Z urungkan. Gambar tersimpan per koin dan timeframe.',
            'Tab Indikator (atau tombol Indikator) menambah indikator dan mengatur angkanya. Dihitung dari candle yang sudah tutup, jadi tidak berubah ke belakang.',
            'Tab Strategi: pilih preset atau racik sendiri, atur SL/TP dan biaya, lalu klik Jalankan. Zona dan tanda masuk/keluar muncul di chart, hasilnya di bawah chart. Klik satu trade untuk melompat ke candle-nya.',
            'Tab Cari koin: jalankan strategi yang sama di banyak koin, lalu klik satu hasil untuk membukanya di chart.',
            'Persen di sebelah harga dibanding candle sebelumnya; "24 jam" dibanding sekitar 24 jam lalu. Kalau feed perpetual tidak bisa diakses, chart memakai data spot dan diberi label.',
          ],
          istilah: ['perpetual', 'timeframe', 'backtest', 'profit_factor', 'win_rate', 'max_drawdown', 'watch', 'paper'],
        }}
      />
      {/* useSearchParams (?symbol / ?tf / ?tab / ?watch / ?run) needs a Suspense boundary */}
      <Suspense fallback={<Skeleton className="h-[640px] w-full rounded-xl" />}>
        <ChartContainer />
      </Suspense>
    </PageContainer>
  )
}
