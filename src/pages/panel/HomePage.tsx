import { useQuery } from '@tanstack/react-query'
import { Check, Minus } from 'lucide-react'
import { useAuth, ROLE_LABELS } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { Skeleton } from '@/components/ui/skeleton'
import { supabase } from '@/lib/supabase'

const TIER_LABELS = { base: 'Base', pro: 'Pro', addon: 'Complemento' } as const

export function HomePage() {
  const { user, membership, hasModule } = useAuth()

  const modules = useQuery({
    queryKey: ['modules'],
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('modules')
        .select('code, name, description, tier')
        .order('sort_order')
      if (error) throw error
      return data
    },
  })

  const firstName = user?.full_name?.split(' ')[0]

  return (
    <>
      <PageHeader
        title={firstName ? `Hola, ${firstName}` : 'Inicio'}
        description={membership ? `${membership.tenant_name} · ${ROLE_LABELS[membership.role]}` : undefined}
      />

      <section className="rounded-lg border bg-card">
        <div className="border-b px-4 py-3">
          <h2 className="text-sm font-semibold">Módulos de la empresa</h2>
          <p className="text-xs text-muted-foreground">
            Las ventas, el inventario y la caja se activan en las próximas fases.
          </p>
        </div>
        <ul className="divide-y">
          {modules.isPending &&
            Array.from({ length: 6 }, (_, i) => (
              <li key={i} className="px-4 py-3">
                <Skeleton className="h-5 w-2/3" />
              </li>
            ))}
          {modules.data?.map((m) => {
            const active = hasModule(m.code)
            return (
              <li key={m.code} className="flex items-center gap-3 px-4 py-3">
                <span
                  className={
                    active
                      ? 'flex size-5 shrink-0 items-center justify-center rounded-full bg-accent text-primary'
                      : 'flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground'
                  }
                  aria-label={active ? 'Activo' : 'Inactivo'}
                >
                  {active ? <Check className="size-3" strokeWidth={3} /> : <Minus className="size-3" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={active ? 'text-sm font-medium' : 'text-sm text-muted-foreground'}>{m.name}</p>
                  {m.description && <p className="truncate text-xs text-muted-foreground">{m.description}</p>}
                </div>
                <span className="text-xs text-muted-foreground">{TIER_LABELS[m.tier]}</span>
              </li>
            )
          })}
        </ul>
      </section>
    </>
  )
}
