import { Children, Fragment, isValidElement, type ReactElement, type ReactNode } from 'react'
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

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children)
  return ''
}

function collectOptions(nodes: ReactNode, out: { value: string; label: string }[] = []) {
  Children.forEach(nodes, (child) => {
    if (!isValidElement(child)) return
    const el = child as ReactElement<{ value?: string | number; children?: ReactNode }>
    if (el.type === 'option') {
      const label = textOf(el.props.children)
      const val = el.props.value !== undefined ? String(el.props.value) : label
      out.push({ value: val, label })
    } else if (el.type === Fragment || el.type === 'optgroup') {
      collectOptions(el.props.children, out)
    }
  })
  return out
}

/**
 * Pixel-centered select across all browsers/OS:
 * Renders a flexbox visual control (exact height/centering of <Input>, single Lucide chevron)
 * with the native <select> overlaid transparently for native dropdown, keyboard & a11y support.
 */
export function Select({ className, value, defaultValue, children, disabled, ...props }: React.ComponentProps<'select'>) {
  const options = collectOptions(children)
  const current = value !== undefined ? String(value) : defaultValue !== undefined ? String(defaultValue) : (options[0]?.value ?? '')
  const selected = options.find((o) => o.value === current) ?? options[0]
  const isPlaceholder = current === ''

  return (
    <div
      className={cn(
        'relative flex h-11 w-full items-center justify-between gap-2 rounded-md border border-border bg-secondary px-3.5 text-[15px] font-medium text-foreground transition-[color,box-shadow,background-color]',
        'has-[:focus-visible]:border-primary has-[:focus-visible]:bg-card has-[:focus-visible]:shadow-[inset_0_0_0_1px_var(--color-primary)]',
        'has-[[aria-invalid=true]]:border-destructive has-[[aria-invalid=true]]:shadow-[inset_0_0_0_1px_var(--color-destructive)]',
        disabled && 'pointer-events-none opacity-50',
        className,
      )}
    >
      <span className={cn('min-w-0 flex-1 truncate leading-none', isPlaceholder && 'font-normal text-muted-foreground')}>
        {selected?.label ?? ''}
      </span>
      <ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <select
        value={value}
        defaultValue={defaultValue}
        disabled={disabled}
        className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0 outline-none disabled:cursor-not-allowed"
        {...props}
      >
        {children}
      </select>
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
