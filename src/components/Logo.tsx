import { useId } from 'react'
import { Droplet } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * Official LlenApp app icon (Brand Manual v1.0, Page 7):
 * Two vertical tubes on Tinta (#14161A) — left nearly full, right half full.
 */
export function LlenappMark({ className }: { className?: string }) {
  const id = useId()
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden className={cn('size-9 shrink-0', className)}>
      <rect width="40" height="40" rx="9.5" fill="#14161A" />
      <defs>
        <clipPath id={`${id}-l`}>
          <rect x="10.2" y="7.5" width="7.4" height="25" rx="3.7" />
        </clipPath>
        <clipPath id={`${id}-r`}>
          <rect x="22.4" y="7.5" width="7.4" height="25" rx="3.7" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-l)`}>
        <rect x="9" y="13.2" width="10" height="20" fill="#2F7DFF" />
      </g>
      <rect x="10.2" y="7.5" width="7.4" height="25" rx="3.7" stroke="#F5F3EC" strokeWidth="2.3" />
      <g clipPath={`url(#${id}-r)`}>
        <rect x="21" y="21.5" width="10" height="12" fill="#2F7DFF" />
      </g>
      <rect x="22.4" y="7.5" width="7.4" height="25" rx="3.7" stroke="#F5F3EC" strokeWidth="2.3" />
    </svg>
  )
}

/**
 * Official LlenApp wordmark `[ll]enapp` (Brand Manual v1.0, Pages 1–4):
 * The two filling tubes form "ll", followed by "enapp" in Bricolage Grotesque 800.
 * `mono` renders the single-ink version for thermal receipts (@media print).
 */
export function LlenappWordmark({
  className,
  size = 'md',
  mono = false,
}: {
  className?: string
  size?: 'sm' | 'md' | 'lg'
  mono?: boolean
}) {
  const id = useId()
  const heights = {
    sm: 'h-4 text-[15px]',
    md: 'h-6 text-[22px]',
    lg: 'h-8 text-[30px]',
  }[size]
  const tubeSizes = {
    sm: 'h-[15px] w-[13px]',
    md: 'h-[22px] w-[19px]',
    lg: 'h-[30px] w-[26px]',
  }[size]

  return (
    <span className={cn('inline-flex items-baseline gap-0 leading-none select-none', heights, className)} aria-label="LlenApp">
      <svg viewBox="0.7 0.7 25.6 30.6" fill="none" aria-hidden className={cn('shrink-0 self-center', tubeSizes)}>
        <defs>
          <clipPath id={`${id}-wl`}>
            <rect x="2" y="2" width="9.5" height="28" rx="4.75" />
          </clipPath>
          <clipPath id={`${id}-wr`}>
            <rect x="15.5" y="2" width="9.5" height="28" rx="4.75" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${id}-wl)`}>
          <rect
            x="0"
            y="8.8"
            width="14"
            height="22"
            className={mono ? 'fill-current' : 'fill-[#1553D6] dark:fill-[#2F7DFF]'}
          />
        </g>
        <rect x="2" y="2" width="9.5" height="28" rx="4.75" stroke="currentColor" strokeWidth="2.6" />
        <g clipPath={`url(#${id}-wr)`}>
          <rect
            x="14"
            y="18.2"
            width="14"
            height="13"
            className={mono ? 'fill-current' : 'fill-[#1553D6] dark:fill-[#2F7DFF]'}
          />
        </g>
        <rect x="15.5" y="2" width="9.5" height="28" rx="4.75" stroke="currentColor" strokeWidth="2.6" />
      </svg>
      <span className="-ml-[1.5px] font-display font-extrabold tracking-[-0.03em]">enapp</span>
    </span>
  )
}

/**
 * Header brand component:
 * - When `name` is omitted or starts with "Llenapp" / "LlenApp", renders the official LlenApp identity.
 * - When `name` is a client water plant (e.g. "Agualivery", Page 9 Rule 3), renders the plant's water-drop badge + plant name.
 */
export function Logo({ name, className }: { name?: string; className?: string }) {
  const isBrand = !name || /^llenapp$/i.test(name.trim())
  const isControl = !!name && /^llenapp\s*·/i.test(name.trim())

  if (isBrand) {
    return (
      <div className={cn('inline-flex min-w-0 items-center', className)}>
        <LlenappWordmark size="md" />
      </div>
    )
  }

  if (isControl) {
    const suffix = name.split('·')[1]?.trim() ?? 'Control'
    return (
      <div className={cn('inline-flex min-w-0 items-center gap-2', className)}>
        <LlenappWordmark size="md" />
        <span className="rounded-sm border px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">{suffix}</span>
      </div>
    )
  }

  return (
    <div className={cn('flex min-w-0 items-center gap-2.5', className)}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-primary text-primary-foreground">
        <Droplet className="size-4.5" strokeWidth={2.2} aria-hidden />
      </span>
      <span className="truncate font-display text-[18px] font-extrabold tracking-tight">{name}</span>
    </div>
  )
}
