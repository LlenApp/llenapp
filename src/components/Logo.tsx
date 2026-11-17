import { Droplet } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Logo({ name, className }: { name?: string; className?: string }) {
  return (
    <div className={cn('flex min-w-0 items-center gap-2', className)}>
      <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
        <Droplet className="size-4" strokeWidth={2} aria-hidden />
      </span>
      <span className="truncate text-sm font-semibold tracking-tight">{name ?? 'Planta'}</span>
    </div>
  )
}
