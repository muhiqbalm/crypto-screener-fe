import { Suspense } from 'react'
import { CandlestickChart } from 'lucide-react'
import { ChartContainer } from '@/components/chart/ChartContainer'
import { PageContainer, PageHeader } from '@/components/shell/page'
import { Skeleton } from '@/components/ui/skeleton'

export const metadata = {
  title: 'Chart',
  description: 'Chart ala TradingView: candle Binance perpetual (USDT) real-time, semua koin, alat gambar, indikator, waktu WIB.',
}

export default function ChartPage() {
  return (
    <PageContainer width="wide" className="space-y-4">
      <PageHeader
        eyebrow="Pasar"
        eyebrowIcon={CandlestickChart}
        title="Chart"
        description="Candle perpetual Binance real-time · semua koin · gambar garis & indikator · waktu WIB."
        help={{
          apaIni:
            'Chart harga kontrak perpetual Binance, mirip TradingView: cari koin apa saja, tarik garis, dan pasang indikator (EMA, Supertrend, Bollinger, Order Block, FVG, BOS/CHoCH, RSI, MACD, dll). Admin juga bisa menampilkan simulasi strategi Lab (PAPER) di atasnya. Tidak ada yang mengirim order sungguhan.',
          caraPakai: [
            'Ketik nama koin di kotak cari (top 200 Binance, koin BMTM ditandai, simbol lain bisa diketik langsung). Bintang menambah koin ke baris favorit.',
            'Koin dan timeframe tersimpan di alamat halaman, jadi bisa dibagikan.',
            'Alat gambar ada di kiri chart: garis tren, garis horizontal, kotak, Fibonacci. Esc batal, Delete hapus, Ctrl/Cmd+Z urungkan. Gambar tersimpan per koin dan timeframe, dan ikut muncul di Studio.',
            'Tombol Indikator menambah atau menghapus indikator dan mengatur angkanya. Indikator dihitung dari candle yang sudah tutup, jadi tidak berubah ke belakang.',
            'Mau menguji ide jadi strategi? Klik "Uji strategi di Studio".',
            'Persen di sebelah harga dibanding candle sebelumnya; "24 jam" dibanding harga sekitar 24 jam lalu.',
            'Kalau feed perpetual tidak bisa diakses, chart memakai data spot dan diberi label.',
          ],
          istilah: ['perpetual', 'timeframe', 'watch', 'paper'],
        }}
      />
      {/* useSearchParams (?symbol / ?tf / ?watch / ?run) needs a Suspense boundary */}
      <Suspense fallback={<Skeleton className="h-[640px] w-full rounded-xl" />}>
        <ChartContainer />
      </Suspense>
    </PageContainer>
  )
}
