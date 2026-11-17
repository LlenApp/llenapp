import { useQuery } from '@tanstack/react-query'
import { Bike } from 'lucide-react'
import { useAuth, ROLE_LABELS, type Role } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'

export function TeamPage() {
  const { membership } = useAuth()
  const tenantId = membership?.tenant_id

  const team = useQuery({
    queryKey: ['team', tenantId],
    enabled: !!tenantId,
    queryFn: async () => {
      const { data: members, error } = await supabase
        .from('tenant_members')
        .select('user_id, role, can_dispatch, is_active')
        .eq('tenant_id', tenantId!)
      if (error) throw error

      const { data: profiles, error: profilesError } = await supabase
        .from('profiles')
        .select('id, full_name, phone')
        .in('id', members.map((m) => m.user_id))
      if (profilesError) throw profilesError

      const byId = new Map(profiles.map((p) => [p.id, p]))
      const order: Record<Role, number> = { owner: 0, admin: 1, seller: 2 }
      return members
        .map((m) => ({ ...m, profile: byId.get(m.user_id) }))
        .sort((a, b) => order[a.role] - order[b.role])
    },
  })

  return (
    <>
      <PageHeader title="Personal" description="Quién trabaja en la empresa y con qué permisos." />

      <section className="rounded-lg border bg-card">
        {team.isError && (
          <p role="alert" className="px-4 py-3 text-sm text-destructive">{toSpanishError(team.error)}</p>
        )}
        <ul className="divide-y">
          {team.isPending &&
            Array.from({ length: 3 }, (_, i) => (
              <li key={i} className="px-4 py-3">
                <Skeleton className="h-5 w-1/2" />
              </li>
            ))}
          {team.data?.map((m) => (
            <li key={m.user_id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{m.profile?.full_name || 'Sin nombre'}</p>
                {m.profile?.phone && <p className="font-mono text-xs text-muted-foreground">{m.profile.phone}</p>}
              </div>
              {m.can_dispatch && (
                <span className="flex items-center gap-1 text-xs text-muted-foreground" title="También reparte">
                  <Bike className="size-3.5" aria-hidden />
                  Reparte
                </span>
              )}
              {!m.is_active && <Badge variant="outline">Inactivo</Badge>}
              <Badge variant={m.role === 'seller' ? 'secondary' : 'success'}>{ROLE_LABELS[m.role]}</Badge>
            </li>
          ))}
        </ul>
      </section>
      <p className="mt-3 text-xs text-muted-foreground">
        Agregar personal y asignar el PIN del punto de venta llega en la Fase 1.
      </p>
    </>
  )
}
