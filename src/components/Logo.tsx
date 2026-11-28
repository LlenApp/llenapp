import { Droplet } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Logo({ name, className }: { name?: string; className?: string }) {
  return (
    <div className={cn('flex min-w-0 items-center gap-2.5', className)}>
      <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-primary text-primary-foreground">
        <Droplet className="size-4.5" strokeWidth={2.2} aria-hidden />
      </span>
      <span className="truncate text-[17px] font-extrabold tracking-tight">{name ?? 'Llenapp'}</span>
    </div>
  )
}
