import { Monitor, Moon, Sun } from 'lucide-react'
import { useTheme, type ThemeChoice } from '@/lib/theme'
import { cn } from '@/lib/utils'

const OPTIONS: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Oscuro', icon: Moon },
  { value: 'system', label: 'Automático', icon: Monitor },
]

/** Segmented control: light / dark / follow the device. */
export function ThemeToggle({ className }: { className?: string }) {
  const [choice, setChoice] = useTheme()
  return (
    <div role="radiogroup" aria-label="Tema" className={cn('grid grid-cols-3 gap-1 rounded-md bg-secondary p-1', className)}>
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={choice === o.value}
          title={o.label}
          onClick={() => setChoice(o.value)}
          className={cn(
            'flex h-8 items-center justify-center gap-1.5 rounded-sm text-xs font-semibold text-muted-foreground',
            choice === o.value && 'bg-card text-foreground shadow-e1',
          )}
        >
          <o.icon className="size-3.5" aria-hidden />
          <span className="sr-only sm:not-sr-only">{o.label === 'Automático' ? 'Auto' : o.label}</span>
        </button>
      ))}
    </div>
  )
}
