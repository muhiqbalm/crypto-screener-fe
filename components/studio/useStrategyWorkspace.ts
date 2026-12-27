'use client'

import { useMemo, useState } from 'react'
import { notify } from '@/lib/utils/toast'
import type { StrategySpec, StudioCatalog, StudioRunResponse, StudioScan, StudioScanRow, StudioTrade, StudioUniverseId } from '@/lib/api/types/studio'
import { BLANK_SPEC, builderToSpec, specFingerprint, specSummary, specToBuilder, type BuilderState } from '@/lib/studio/builder'
import type { ChartFocus } from '@/lib/studio/overlays'
import { studioErrorMessage } from '@/lib/studio/errors'
import { useCreateStudioScan, useStudioRun } from '@/lib/queries/studio'

export const CUSTOM_PRESET = '__custom'
export const BAR_OPTIONS = [500, 1000, 2000, 3000]
/** Scans accept 300..1500 bars (KONTRAK-STUDIO.md). */
const SCAN_MAX_BARS = 1500

interface FormState {
  builder: BuilderState
  presetId: string
  /** Fingerprint of the preset as loaded, to mark "(diubah)". */
  presetBase: string
}

function initialForm(catalog: StudioCatalog): FormState {
  const preset = catalog.presets[0]
  const builder = specToBuilder(preset?.strategy ?? BLANK_SPEC, catalog)
  return { builder, presetId: preset?.id ?? CUSTOM_PRESET, presetBase: specFingerprint(builderToSpec(builder, catalog).spec) }
}

const INVALID = 'Ada isian strategi yang perlu dicek dulu.'

/**
 * Strategy state of the chart page (Strategi + Cari koin tabs, results under
 * the chart): the builder (first preset until edited), the last quick run, the
 * picked trade, and the scans. Coin and timeframe are NOT kept here: they are
 * the chart's (URL). The strategy maths stays in the backend (POST /studio/run,
 * /studio/scans); this hook only sends the spec and keeps the answer.
 */
export function useStrategyWorkspace(catalog: StudioCatalog | undefined) {
  const run = useStudioRun()
  const createScan = useCreateStudioScan()

  const initial = useMemo(() => (catalog ? initialForm(catalog) : null), [catalog])
  const [edited, setEdited] = useState<FormState | null>(null)
  const form = edited ?? initial
  const [bars, setBars] = useState(1000)
  const [showErrors, setShowErrors] = useState(false)

  const [result, setResult] = useState<StudioRunResponse | null>(null)
  const [lastRun, setLastRun] = useState<{ symbol: string; timeframe: string; fp: string } | null>(null)
  const [focus, setFocus] = useState<ChartFocus | null>(null)
  const [selectedTrade, setSelectedTrade] = useState<number | null>(null)

  const [universe, setUniverse] = useState<StudioUniverseId>('top100')
  const [activeScanId, setActiveScanId] = useState<number | null>(null)
  const [scanSpecs, setScanSpecs] = useState<Record<number, StrategySpec>>({})

  const converted = useMemo(() => (catalog && form ? builderToSpec(form.builder, catalog) : null), [catalog, form])
  const fp = converted ? specFingerprint(converted.spec) : ''
  const hasErrors = converted ? Object.keys(converted.errors).length > 0 : true
  const preset = catalog?.presets.find((p) => p.id === form?.presetId)
  const presetEdited = Boolean(preset) && fp !== form?.presetBase
  const strategyName = preset ? `${preset.name}${presetEdited ? ' (diubah)' : ''}` : 'Racikan sendiri'
  const strategyLabel = converted ? `${strategyName} · ${specSummary(converted.spec)}` : strategyName

  const setBuilder = (builder: BuilderState) => {
    if (form) setEdited({ ...form, builder })
  }

  const pickPreset = (id: string) => {
    if (!catalog || !form) return
    const p = catalog.presets.find((x) => x.id === id)
    if (!p) {
      setEdited({ ...form, presetId: id })
      return
    }
    const next = specToBuilder(p.strategy, catalog)
    setEdited({ builder: next, presetId: id, presetBase: specFingerprint(builderToSpec(next, catalog).spec) })
    setShowErrors(false)
  }

  const validSpec = (): StrategySpec | null => {
    if (!converted || hasErrors) {
      setShowErrors(true)
      notify.error(INVALID)
      return null
    }
    return converted.spec
  }

  const runWith = (symbol: string, timeframe: string, spec: StrategySpec) => {
    setFocus(null)
    setSelectedTrade(null)
    run.mutate(
      { symbol, timeframe, bars, strategy: spec },
      {
        onSuccess: (data) => {
          setResult(data)
          setLastRun({ symbol, timeframe, fp: specFingerprint(spec) })
        },
      },
    )
  }

  /** Jalankan: the builder's strategy on the chart's coin and timeframe. */
  const runOn = (symbol: string, timeframe: string) => {
    const spec = validSpec()
    if (spec) runWith(symbol, timeframe, spec)
  }

  /** Back to a pure market chart. */
  const clearResult = () => {
    setResult(null)
    setLastRun(null)
    setFocus(null)
    setSelectedTrade(null)
    run.reset()
  }

  /** Starts a scan of the builder's strategy; false when the form is invalid. */
  const startScan = (timeframe: string): boolean => {
    const spec = validSpec()
    if (!spec) return false
    createScan.mutate(
      { timeframe, universe, bars: Math.min(bars, SCAN_MAX_BARS), strategy: spec },
      {
        onSuccess: (res) => {
          setActiveScanId(res.scan_id)
          setScanSpecs((m) => ({ ...m, [res.scan_id]: spec }))
        },
      },
    )
    return true
  }

  /**
   * A scan row: run the scan's own strategy on that coin. The scan detail echoes
   * its (normalised) strategy; older payloads fall back to what we sent. The
   * caller moves the chart to the coin / timeframe.
   */
  const openFromScan = (row: StudioScanRow, scan: StudioScan) => {
    const known = scan.strategy ?? scanSpecs[scan.scan_id]
    const spec = known ?? (hasErrors || !converted ? null : converted.spec)
    if (known && catalog && specFingerprint(known) !== fp) {
      const builder = specToBuilder(known, catalog)
      setEdited({ builder, presetId: CUSTOM_PRESET, presetBase: specFingerprint(builderToSpec(builder, catalog).spec) })
    }
    if (spec) runWith(row.symbol, scan.timeframe, spec)
    else {
      setShowErrors(true)
      notify.error(INVALID)
    }
  }

  const selectTrade = (t: StudioTrade) => {
    setSelectedTrade(t.entry_t)
    setFocus({ t: t.entry_t, nonce: Date.now(), trade: t })
  }

  const runError = run.error
    ? studioErrorMessage(run.error, { tooMany: 'Uji lain masih berjalan atau terlalu sering. Tunggu beberapa detik lalu coba lagi.' })
    : null
  const scanError = createScan.error
    ? studioErrorMessage(createScan.error, { tooMany: 'Scan lain masih jalan. Tunggu sampai selesai atau batalkan dulu.' })
    : null

  return {
    builder: form?.builder ?? null,
    setBuilder,
    presetId: form?.presetId ?? CUSTOM_PRESET,
    preset,
    presetEdited,
    pickPreset,
    bars,
    setBars,
    errors: showErrors && converted ? converted.errors : {},
    fp,
    strategyName,
    strategyLabel,
    runOn,
    runPending: run.isPending,
    runError,
    result,
    lastRun,
    clearResult,
    focus,
    selectedTrade,
    selectTrade,
    universe,
    setUniverse,
    activeScanId,
    setActiveScanId,
    startScan,
    scanStarting: createScan.isPending,
    scanError,
    openFromScan,
  }
}

export type StrategyWorkspace = ReturnType<typeof useStrategyWorkspace>
