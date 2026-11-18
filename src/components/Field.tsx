import type { ReactNode } from 'react'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

/** Label + control + optional hint/error, consistently spaced. */
export function Field({
  id,
  label,
  error,
  hint,
  children,
  className,
}: {
  id: string
  label: string
  error?: string
  hint?: string
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  )
}

/** Native select with the same look as <Input>. */
export function Select({ className, ...props }: React.ComponentProps<'select'>) {
  return (
    <select
      className={cn(
        'h-11 w-full rounded-md border border-border bg-secondary px-3 text-[15px] font-medium outline-none focus-visible:border-primary focus-visible:bg-card focus-visible:shadow-[inset_0_0_0_1px_var(--color-primary)] focus-visible:outline-none disabled:opacity-50',
        className,
      )}
      {...props}
    />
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
