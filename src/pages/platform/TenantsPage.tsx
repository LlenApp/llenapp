import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PageHeader } from '@/components/AppShell'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { cn } from '@/lib/utils'

/** Platform admin: companies and which modules each one has. */
export function TenantsPage() {
  const queryClient = useQueryClient()

  const data = useQuery({
    queryKey: ['platform-tenants'],
    queryFn: async () => {
      const [tenants, modules, enabled] = await Promise.all([
        supabase.from('tenants').select('id, name, slug, is_active').order('name'),
        supabase.from('modules').select('code, name, tier').order('sort_order'),
        supabase.from('tenant_modules').select('tenant_id, module_code, enabled'),
      ])
      for (const r of [tenants, modules, enabled]) if (r.error) throw r.error
      const on = new Set(
        (enabled.data ?? []).filter((r) => r.enabled).map((r) => `${r.tenant_id}:${r.module_code}`),
      )
      return { tenants: tenants.data ?? [], modules: modules.data ?? [], on }
    },
  })

  const toggle = useMutation({
    mutationFn: async (v: { tenantId: string; code: string; enabled: boolean }) => {
      const { error } = await supabase.rpc('set_tenant_module', {
        p_tenant_id: v.tenantId,
        p_module_code: v.code,
        p_enabled: v.enabled,
      })
      if (error) throw error
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['platform-tenants'] })
      queryClient.invalidateQueries({ queryKey: ['my-context'] })
    },
  })

  return (
    <>
      <PageHeader title="Empresas" description="Activa o desactiva módulos por empresa." />

      {toggle.isError && (
        <p role="alert" className="mb-4 text-sm text-destructive">{toSpanishError(toggle.error)}</p>
      )}
      {data.isError && <p role="alert" className="text-sm text-destructive">{toSpanishError(data.error)}</p>}
      {data.isPending && <Skeleton className="h-64" />}

      <div className="space-y-4">
        {data.data?.tenants.map((t) => (
          <section key={t.id} className="rounded-lg border bg-card">
            <div className="flex items-center justify-between border-b px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold">{t.name}</h2>
                <p className="font-mono text-xs text-muted-foreground">{t.slug}</p>
              </div>
              {!t.is_active && <Badge variant="warning">Suspendida</Badge>}
            </div>
            <div className="flex flex-wrap gap-2 p-4">
              {data.data.modules.map((m) => {
                const enabled = data.data.on.has(`${t.id}:${m.code}`)
                const locked = m.code === 'core'
                return (
                  <button
                    key={m.code}
                    type="button"
                    aria-pressed={enabled}
                    disabled={locked || toggle.isPending}
                    onClick={() => toggle.mutate({ tenantId: t.id, code: m.code, enabled: !enabled })}
                    className={cn(
                      'h-8 rounded-md border px-3 text-xs transition-colors disabled:cursor-not-allowed',
                      enabled
                        ? 'border-primary/30 bg-accent font-medium text-accent-foreground'
                        : 'text-muted-foreground hover:bg-secondary',
                    )}
                  >
                    {m.name}
                  </button>
                )
              })}
            </div>
          </section>
        ))}
      </div>
    </>
  )
}
