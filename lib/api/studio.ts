import { request } from './client'
import type {
  StudioCatalog,
  StudioOverlaysRequest,
  StudioOverlaysResponse,
  StudioRunRequest,
  StudioRunResponse,
  StudioScan,
  StudioScanCancelResponse,
  StudioScanCreateResponse,
  StudioScanRequest,
  StudioUniverse,
} from './types/studio'

/** Studio routes (KONTRAK-STUDIO.md). The client sends the Lab's Bearer JWT for this prefix (PATHS.studioPrefix). */
const P = '/api/v1/studio'
const id = (v: number | string) => encodeURIComponent(String(v))

/** Studio strategi endpoints: catalog, one-symbol run, chart indicators, universe and the scanner. */
export const studioApi = {
  getCatalog(signal?: AbortSignal): Promise<StudioCatalog> {
    return request<StudioCatalog>('GET', `${P}/catalog`, undefined, signal)
  },
  getUniverse(top = 200, signal?: AbortSignal): Promise<StudioUniverse> {
    return request<StudioUniverse>('GET', `${P}/universe?top=${top}`, undefined, signal)
  },
  run(body: StudioRunRequest, signal?: AbortSignal): Promise<StudioRunResponse> {
    return request<StudioRunResponse>('POST', `${P}/run`, body, signal)
  },
  /** Indicator drawings for the Pasar chart (same blocks as /run, no backtest). */
  overlays(body: StudioOverlaysRequest, signal?: AbortSignal): Promise<StudioOverlaysResponse> {
    return request<StudioOverlaysResponse>('POST', `${P}/overlays`, body, signal)
  },
  createScan(body: StudioScanRequest): Promise<StudioScanCreateResponse> {
    return request<StudioScanCreateResponse>('POST', `${P}/scans`, body)
  },
  getScans(signal?: AbortSignal): Promise<StudioScan[]> {
    return request<StudioScan[]>('GET', `${P}/scans`, undefined, signal)
  },
  getScan(scanId: number, signal?: AbortSignal): Promise<StudioScan> {
    return request<StudioScan>('GET', `${P}/scans/${id(scanId)}`, undefined, signal)
  },
  cancelScan(scanId: number): Promise<StudioScanCancelResponse> {
    return request<StudioScanCancelResponse>('POST', `${P}/scans/${id(scanId)}/cancel`)
  },
}
