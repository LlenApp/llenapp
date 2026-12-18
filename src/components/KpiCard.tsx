import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { LucideIcon } from 'lucide-react'
import { ArrowUpRight } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

/**
 * Identidad 2.1 KPI card:
 * - Fine 1px border (#24304A) on the superficie card (#121A29), zero shadows.
 * - ETIQUETA label (Inter 600, 12px uppercase Niebla) + big Bricolage Grotesque 800 value.
 * - `highlight` is the screen's main KPI: Corriente gradient (#1F3BFF → #2F7DFF) with white text.
 *   Use it once per screen.
 */
export function KpiCard({
  label,
  value,
  sub,
  to,
  loading,
  highlight,
  icon: Icon,
  className,
}: {
  label: string
  value: string
  sub?: ReactNode
  to?: string
  loading?: boolean
  highlight?: boolean
  icon?: LucideIcon
  className?: string
}) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className={cn('min-w-0 text-[12px] leading-4 font-semibold tracking-[0.06em] uppercase', highlight ? 'text-white/80' : 'text-muted-foreground')}>
          {label}
        </span>
        {highlight ? (
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.25)]">
            <ArrowUpRight className="size-4" strokeWidth={2.4} aria-hidden />
          </span>
        ) : Icon ? (
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md border bg-background text-muted-foreground">
            <Icon className="size-4" aria-hidden />
          </span>
        ) : null}
      </div>
      {loading ? (
        <Skeleton className={cn('h-9 w-28', highlight && 'bg-white/20')} />
      ) : (
        <span className="truncate font-display text-[28px] leading-9 font-extrabold tracking-tight tabular-nums md:text-[32px] md:leading-10">
          {value}
        </span>
      )}
      {sub && <span className={cn('truncate text-xs', highlight ? 'text-white/85' : 'text-muted-foreground')}>{sub}</span>}
    </>
  )
  const classes = cn(
    'flex min-w-0 flex-col gap-2.5 rounded-lg border bg-card p-5 transition-colors hover:bg-secondary/60',
    highlight && 'bg-corriente border-transparent hover:bg-transparent hover:brightness-110',
    className,
  )
  return to ? (
    <Link to={to} className={classes}>{body}</Link>
  ) : (
    <div className={classes}>{body}</div>
  )
}
