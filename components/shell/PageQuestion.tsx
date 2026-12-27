'use client'

import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils/cn'
import { activeNavItem } from '@/lib/nav'

/**
 * "Halaman ini menjawab: …" line under a page title (menu v3, CEO 27 Des 2026).
 * The question comes from the menu item that owns the current path
 * (lib/nav.ts `question`), so every menu page gets the same line without each
 * page repeating it. Pages outside the menu (settings, webhook log) show nothing.
 */
export function PageQuestion({ className }: { className?: string }) {
  const pathname = usePathname()
  const question = activeNavItem(pathname ?? '')?.question
  if (!question) return null
  return (
    <p className={cn('text-sm leading-snug text-muted-foreground', className)}>
      <span className="font-semibold text-foreground">Halaman ini menjawab:</span> {question}
    </p>
  )
}
