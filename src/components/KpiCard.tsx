import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { LucideIcon } from 'lucide-react'
import { ArrowUpRight } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

/**
 * Brand Manual v1.0 KPI card ("Tinta, marfil y un solo azul"):
 * - Fine 1px border (#2B2F37) on #1B1E24 card surface, zero shadows.
 * - Page 6 typography: ETIQUETA label (Inter 600, 12px uppercase Piedra) + Bricolage Grotesque 800 value.
 * - `highlight` adds a crisp liquid-blue accent indicator without overpowering the dark Tinta hierarchy.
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
        <span className="min-w-0 text-[12px] leading-4 font-semibold tracking-[0.06em] text-muted-foreground uppercase">
          {label}
        </span>
        {highlight ? (
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <ArrowUpRight className="size-4" strokeWidth={2.4} aria-hidden />
          </span>
        ) : Icon ? (
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md border bg-background text-muted-foreground">
            <Icon className="size-4" aria-hidden />
          </span>
        ) : null}
      </div>
      {loading ? (
        <Skeleton className="h-9 w-28" />
      ) : (
        <span className="truncate font-display text-[28px] leading-9 font-extrabold tracking-tight tabular-nums md:text-[32px] md:leading-10">
          {value}
        </span>
      )}
      {sub && <span className="truncate text-xs text-muted-foreground">{sub}</span>}
    </>
  )
  const classes = cn(
    'flex min-w-0 flex-col gap-2.5 rounded-lg border bg-card p-5 transition-colors hover:bg-secondary/60',
    highlight && 'border-primary/50',
    className,
  )
  return to ? (
    <Link to={to} className={classes}>{body}</Link>
  ) : (
    <div className={classes}>{body}</div>
  )
}
