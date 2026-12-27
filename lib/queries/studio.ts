'use client'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { studioApi } from '@/lib/api/studio'
import type { StudioRunRequest, StudioScanRequest } from '@/lib/api/types/studio'
import { isScanActive, scanPollInterval } from '@/lib/studio/scan'

export const studioKeys = {
  all: ['studio'] as const,
  catalog: () => [...studioKeys.all, 'catalog'] as const,
  universe: (top: number) => [...studioKeys.all, 'universe', top] as const,
  scans: () => [...studioKeys.all, 'scans'] as const,
  scan: (id: number) => [...studioKeys.all, 'scan', id] as const,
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
