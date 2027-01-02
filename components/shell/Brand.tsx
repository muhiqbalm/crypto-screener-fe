import Link from 'next/link'
import { BarChart2 } from 'lucide-react'
import { cn } from '@/lib/utils/cn'

/** BMTM logo mark + wordmark. `compact` hides "MoonTrade" on phones (the top bar has three buttons). */
export function Brand({
  href = '/beranda',
  size = 'md',
  compact,
  className,
}: {
  href?: string
  size?: 'md' | 'lg'
  compact?: boolean
  className?: string
}) {
  const lg = size === 'lg'
  return (
    <Link
      href={href}
      className={cn('flex items-center gap-2.5 rounded-md tracking-tight transition-opacity hover:opacity-85', className)}
      aria-label="BMTM MoonTrade — beranda"
    >
      <span
        className={cn(
          'flex items-center justify-center rounded-xl bg-brand text-brand-foreground',
          lg ? 'h-10 w-10' : 'h-9 w-9',
        )}
      >
        <BarChart2 className={lg ? 'h-5 w-5' : 'h-[18px] w-[18px]'} aria-hidden="true" />
      </span>
      <span className="flex items-baseline gap-1.5 leading-none">
        <span className={cn('display font-extrabold tracking-wide text-foreground', lg ? 'text-2xl' : 'text-lg')}>BMTM</span>
        <span className={cn('display font-semibold text-muted-foreground', lg ? 'text-xl' : 'text-base', compact && 'hidden sm:inline')}>MoonTrade</span>
      </span>
    </Link>
  )
}
