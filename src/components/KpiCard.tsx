import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { LucideIcon } from 'lucide-react'
import { ArrowUpRight } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { TONE_SOFT, type ModuleTone } from '@/components/AppShell'
import { cn } from '@/lib/utils'

/**
 * N1 "pulse" card: a key figure. At most 4 in a row and only the first one
 * is `highlight` (primary color); the rest show their module color in the icon.
 */
export function KpiCard({
  label,
  value,
  sub,
  to,
  loading,
  highlight,
  tone,
  icon: Icon,
  className,
}: {
  label: string
  value: string
  sub?: ReactNode
  to?: string
  loading?: boolean
  highlight?: boolean
  tone?: ModuleTone
  icon?: LucideIcon
  className?: string
}) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className={cn('min-w-0 text-sm leading-5 font-semibold', highlight ? 'text-primary-foreground' : 'text-muted-foreground')}>{label}</span>
        {highlight ? (
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-foreground text-primary">
            <ArrowUpRight className="size-4" strokeWidth={2.4} aria-hidden />
          </span>
        ) : Icon ? (
          <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-md', tone ? TONE_SOFT[tone] : 'bg-secondary text-muted-foreground')}>
            <Icon className="size-4" aria-hidden />
          </span>
        ) : null}
      </div>
      {loading ? (
        <Skeleton className={cn('h-9 w-28', highlight && 'bg-primary-foreground/30')} />
      ) : (
        <span className="truncate text-[28px] leading-9 font-bold tabular-nums md:text-[32px] md:leading-10">{value}</span>
      )}
      {sub && <span className={cn('truncate text-xs', highlight ? 'text-primary-foreground/90' : 'text-muted-foreground')}>{sub}</span>}
    </>
  )
  const classes = cn(
    'flex min-w-0 flex-col gap-3 rounded-lg p-5',
    highlight ? 'bg-primary text-primary-foreground hover:bg-primary-hover' : 'border bg-card hover:bg-secondary',
    className,
  )
  return to ? (
    <Link to={to} className={classes}>{body}</Link>
  ) : (
    <div className={classes}>{body}</div>
  )
}
