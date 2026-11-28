import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

/** Label + control + optional hint/error, consistently spaced. */
export function Field({
  id,
  label,
  error,
  hint,
  meta,
  children,
  className,
}: {
  id: string
  label: string
  error?: string
  hint?: string
  meta?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        {meta}
      </div>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  )
}

/** Native select with vertically centered text, custom chevron, and exact <Input> height/focus. */
export function Select({ className, value, ...props }: React.ComponentProps<'select'>) {
  const isPlaceholder = value === ''
  return (
    <div className="relative flex w-full items-center">
      <select
        value={value}
        className={cn(
          'h-11 w-full cursor-pointer appearance-none rounded-md border border-border bg-secondary py-0 pr-9 pl-3.5 text-[15px] leading-normal font-medium text-foreground transition-[color,box-shadow,background-color] outline-none',
          'focus-visible:border-primary focus-visible:bg-card focus-visible:shadow-[inset_0_0_0_1px_var(--color-primary)] focus-visible:outline-none',
          'aria-invalid:border-destructive aria-invalid:shadow-[inset_0_0_0_1px_var(--color-destructive)]',
          'disabled:cursor-not-allowed disabled:opacity-50',
          isPlaceholder && 'font-normal text-muted-foreground',
          className,
        )}
        {...props}
      />
      <ChevronDown
        className="pointer-events-none absolute right-3 size-4 shrink-0 text-muted-foreground"
        aria-hidden
      />
    </div>
  )
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null
  return (
    <p role="alert" className="text-sm font-medium text-destructive">
      {children}
    </p>
  )
}

export function WarningBox({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="rounded-md bg-warning-muted px-3.5 py-2.5 text-sm font-medium text-warning">
      {children}
    </div>
  )
}
