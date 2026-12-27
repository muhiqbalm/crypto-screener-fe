'use client'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { studioApi } from '@/lib/api/studio'
import { ApiError } from '@/lib/api/errors'
import type { StudioOverlaysRequest, StudioRunRequest, StudioScanRequest } from '@/lib/api/types/studio'
import { isScanActive, scanPollInterval } from '@/lib/studio/scan'

export const studioKeys = {
  all: ['studio'] as const,
  catalog: () => [...studioKeys.all, 'catalog'] as const,
  universe: (top: number) => [...studioKeys.all, 'universe', top] as const,
  scans: () => [...studioKeys.all, 'scans'] as const,
  scan: (id: number) => [...studioKeys.all, 'scan', id] as const,
  overlays: (req: StudioOverlaysRequest | null) => [...studioKeys.all, 'overlays', req] as const,
}

/** Recent-scans list polls slower, and only while one of them is still active. */
const LIST_POLL_MS = 10_000

export function useStudioCatalog() {
  return useQuery({
    queryKey: studioKeys.catalog(),
    queryFn: ({ signal }) => studioApi.getCatalog(signal),
    staleTime: 10 * 60_000,
  })
}

/** Binance USD-M perps by 24h volume (the backend caches it for an hour). */
export function useStudioUniverse(top = 200) {
  return useQuery({
    queryKey: studioKeys.universe(top),
    queryFn: ({ signal }) => studioApi.getUniverse(top, signal),
    staleTime: 30 * 60_000,
  })
}

/** One-symbol run (chart + quick backtest). Synchronous on the server, max ~15 s. */
export function useStudioRun() {
  return useMutation({
    mutationFn: (body: StudioRunRequest) => studioApi.run(body),
  })
}

export function useStudioScans() {
  return useQuery({
    queryKey: studioKeys.scans(),
    queryFn: ({ signal }) => studioApi.getScans(signal),
    refetchInterval: (q) => (q.state.data?.some((s) => isScanActive(s.status)) ? LIST_POLL_MS : false),
    refetchIntervalInBackground: false,
  })
}

/** Scan detail; polls every 2.5 s while queued/running (lib/studio/scan.ts scanPollInterval). */
export function useStudioScan(id: number | null) {
  return useQuery({
    queryKey: studioKeys.scan(id ?? -1),
    queryFn: ({ signal }) => studioApi.getScan(id as number, signal),
    enabled: id !== null,
    refetchInterval: (q) => scanPollInterval(q.state.data, q.state.status === 'error'),
    refetchIntervalInBackground: false,
  })
}

export function useCreateStudioScan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: StudioScanRequest) => studioApi.createScan(body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: studioKeys.scans() })
    },
  })
}

export function useCancelStudioScan() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: number) => studioApi.cancelScan(id),
    onSuccess: (_data, id) => {
      void qc.invalidateQueries({ queryKey: studioKeys.scan(id) })
      void qc.invalidateQueries({ queryKey: studioKeys.scans() })
    },
  })
}

const TF_MS: Record<string, number> = { '15m': 900_000, '1h': 3_600_000, '4h': 14_400_000, '1d': 86_400_000 }
/** The backend counts a bar as closed 10 s after its close time. */
const CLOSE_GRACE_MS = 12_000

/** Milliseconds until the next candle of `tf` closes (plus the backend grace), at least 30 s. */
export function msUntilNextClose(tf: string, now = Date.now()): number | false {
  const step = TF_MS[tf]
  if (!step) return false
  const next = Math.floor(now / step) * step + step
  return Math.max(30_000, next - now + CLOSE_GRACE_MS)
}

/**
 * Indicator drawings for Pasar → Chart (POST /studio/overlays). Refetched once
 * each candle closes (indicators use closed bars only). While a new symbol /
 * timeframe loads, the previous drawings are NOT kept (they would sit on the
 * wrong candles); a parameter change on the same chart keeps them until the
 * new ones arrive. Busy answers (429 / 503) are retried twice.
 */
export function useStudioOverlays(req: StudioOverlaysRequest | null) {
  return useQuery({
    queryKey: studioKeys.overlays(req),
    queryFn: ({ signal }) => studioApi.overlays(req as StudioOverlaysRequest, signal),
    enabled: req !== null && req.blocks.length > 0,
    staleTime: 60_000,
    refetchInterval: () => (req ? msUntilNextClose(req.timeframe) : false),
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
    retry: (count, err) => count < 2 && err instanceof ApiError && (err.status === 429 || err.status === 503),
    retryDelay: 3_000,
    placeholderData: (prev, prevQuery) => {
      const p = prevQuery?.queryKey[2] as StudioOverlaysRequest | null | undefined
      return p && req && p.symbol === req.symbol && p.timeframe === req.timeframe ? prev : undefined
    },
  })
}
