'use client'

import { FlaskConical, Search, Shapes, SlidersHorizontal, type LucideIcon } from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils/cn'
import type { ChartTab } from '@/lib/chart/params'

const TABS: { value: ChartTab; label: string; icon: LucideIcon }[] = [
  { value: 'indikator', label: 'Indikator', icon: SlidersHorizontal },
  { value: 'strategi', label: 'Strategi', icon: Shapes },
  { value: 'cari', label: 'Cari koin', icon: Search },
  { value: 'lab', label: 'Lab', icon: FlaskConical },
]

/**
 * Right panel of /chart (under the chart on phones): Indikator · Strategi ·
 * Cari koin · Lab (admin only; hidden for everyone else). The open tab lives in
 * the URL (?tab=), so the parent owns it. 44px tab targets.
 */
export function ChartSidePanel({
  tab,
  onTab,
  showLab,
  panes,
  className,
}: {
  tab: ChartTab
  onTab: (t: ChartTab) => void
  showLab: boolean
  panes: Record<ChartTab, React.ReactNode>
  className?: string
}) {
  const tabs = TABS.filter((t) => t.value !== 'lab' || showLab)
  return (
    <aside aria-label="Panel chart" className={cn('min-w-0 rounded-3xl border bg-card text-card-foreground', className)}>
      <Tabs value={tab} onValueChange={(v) => onTab(v as ChartTab)}>
        <TabsList
          aria-label="Panel chart"
          className={cn(
            'sticky top-0 z-10 grid h-auto w-full gap-1 rounded-none rounded-t-3xl border-b bg-card/95 p-2 backdrop-blur',
            tabs.length === 4 ? 'grid-cols-4' : 'grid-cols-3',
          )}
        >
          {tabs.map((t) => (
            <TabsTrigger
              key={t.value}
              value={t.value}
              className="h-11 min-w-0 gap-1.5 rounded-full px-1 text-xs font-semibold min-[400px]:px-2 min-[400px]:text-sm data-[state=active]:pill-on"
            >
              {/* Icons only where the panel is wide (stacked under the chart, or 2xl): at lg/xl the 380–420px panel needs the room for the full labels. */}
              <t.icon className="hidden h-4 w-4 shrink-0 sm:block lg:hidden 2xl:block" aria-hidden="true" />
              <span className="truncate">{t.label}</span>
            </TabsTrigger>
          ))}
        </TabsList>
        {tabs.map((t) => (
          <TabsContent key={t.value} value={t.value} className={cn('mt-0', t.value === 'indikator' ? 'p-0' : 'p-4')}>
            {panes[t.value]}
          </TabsContent>
        ))}
      </Tabs>
    </aside>
  )
}
