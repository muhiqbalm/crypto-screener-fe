'use client'

import { useEffect, useRef } from 'react'
import { createChart, ColorType, type Time } from 'lightweight-charts'
import { useTheme } from 'next-themes'
import { withAlpha } from '@/components/chart/primitives'
import { getChartTheme } from '@/lib/chart-theme'
import { chartTickLabel, chartTimeLabel, toChartTime } from '@/lib/chart/candles'
import type { StudioPoint } from '@/lib/api/types/studio'

/** Sorted, de-duplicated (last value wins) equity points in chart time. */
export function equitySeries(points: StudioPoint[]): { time: Time; value: number }[] {
  const out: { time: Time; value: number }[] = []
  for (const p of [...points].filter((x) => Number.isFinite(x.t) && Number.isFinite(x.v)).sort((a, b) => a.t - b.t)) {
    const t = toChartTime(p.t) as Time
    if (out.length > 0 && out[out.length - 1].time === t) out[out.length - 1] = { time: t, value: p.v }
    else out.push({ time: t, value: p.v })
  }
  return out
}

/**
 * Equity curve of a Studio run (starts at 100), same look as the Lab
 * EquityChart: transparent background, app number format, no pan/zoom, with a
 * dashed baseline at 100.
 */
export function StudioEquityChart({ points, daily }: { points: StudioPoint[]; daily?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const { resolvedTheme } = useTheme()
  const isDark = resolvedTheme !== 'light'

  useEffect(() => {
    if (!ref.current) return
    const theme = getChartTheme(isDark)
    const chart = createChart(ref.current, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: theme.text,
        fontFamily: theme.fontFamily,
        fontSize: theme.fontSize,
      },
      grid: { vertLines: { visible: false }, horzLines: { color: theme.grid } },
      localization: {
        priceFormatter: theme.priceFormatter,
        timeFormatter: (t: Time) => `${chartTimeLabel(Number(t), daily)} WIB`,
      },
      rightPriceScale: { borderVisible: false, scaleMargins: theme.scaleMargins },
      timeScale: { borderVisible: false, tickMarkFormatter: (t: Time, type: number) => chartTickLabel(Number(t), type) },
      handleScroll: false,
      handleScale: false,
    })
    const data = equitySeries(points)
    const lastV = data.length > 0 ? data[data.length - 1].value : 100
    const series = chart.addAreaSeries({
      lineColor: lastV >= 100 ? theme.up : theme.down,
      topColor: withAlpha(lastV >= 100 ? theme.up : theme.down, 0.18),
      bottomColor: withAlpha(lastV >= 100 ? theme.up : theme.down, 0),
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
    })
    series.setData(data)
    series.createPriceLine({ price: 100, color: theme.crosshair, lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: 'Modal awal' })
    chart.timeScale().fitContent()
    return () => chart.remove()
  }, [points, isDark, daily])

  return <div ref={ref} className="h-[220px] w-full sm:h-[260px]" role="img" aria-label="Kurva modal, mulai dari 100" />
}
