import { ApiError, apiErrorDetail } from '@/lib/api/errors'
import { describeError } from '@/components/shell/error-copy'

/** True when a string looks technical (English stack / exception text) and must not be shown as-is. */
function looksTechnical(s: string): boolean {
  return /Traceback|Exception|ApiError|^\w+Error:|[{}[\]]|\bundefined\b/.test(s)
}

/**
 * Indonesian message for a Studio error. The Studio backend writes its
 * `detail` in Indonesian (KONTRAK-STUDIO.md), so a plain-text detail is shown
 * as-is (422 bad input, 404 unknown symbol/scan, 429 limits, 502/503/504
 * data or time limits). Everything else
 * falls back to the app-wide mapping.
 */
export function studioErrorMessage(err: unknown, opts: { tooMany?: string } = {}): { title: string; message: string } {
  const detail = apiErrorDetail(err)
  const plain = detail && !looksTechnical(detail) ? detail : null
  if (err instanceof ApiError && err.status === 429) {
    return {
      title: 'Tunggu sebentar',
      message: plain ?? opts.tooMany ?? 'Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.',
    }
  }
  if (err instanceof ApiError && err.status === 404) {
    return { title: 'Tidak ditemukan', message: plain ?? 'Simbol atau data tidak ditemukan.' }
  }
  if (plain && err instanceof ApiError && err.status !== undefined && err.status >= 400 && err.status !== 401 && err.status !== 403) {
    // 422 rejected input; 502 Binance data failed; 503 shared weight budget busy; 504 run took > 15 s.
    const title = err.status >= 500 ? (err.status === 504 ? 'Terlalu lama' : 'Data belum bisa diambil') : 'Permintaan ditolak'
    return { title, message: plain }
  }
  const copy = describeError(err)
  return { title: copy.title, message: copy.hint ? `${copy.message} ${copy.hint}` : copy.message }
}
