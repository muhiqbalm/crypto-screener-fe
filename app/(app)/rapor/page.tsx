import { Suspense } from 'react'
import { PageContainer } from '@/components/shell/page'
import { LoadingState } from '@/components/shell/states'
import { RaporView } from '@/components/rapor/RaporView'
import './print.css'

export const metadata = {
  title: 'Rapor',
  description:
    'Strategi dan sinyal terbukti atau tidak: laporan mingguan, hasil paper tiap preset, dan rekam jejak setiap sinyal dalam satu halaman.',
}

/**
 * Open to every logged-in account (the weekly report); RaporView keeps the Paper and Sinyal
 * tabs for admins, and the backend enforces it. Replaces /lab/report, /lab/arena, /lab/signals
 * and /journal, which redirect here (next.config.ts).
 */
export default function RaporPage() {
  return (
    <PageContainer width="wide">
      {/* useSearchParams (?tab= and each tab's filters) needs a Suspense boundary */}
      <Suspense fallback={<LoadingState rows={8} />}>
        <RaporView />
      </Suspense>
    </PageContainer>
  )
}
