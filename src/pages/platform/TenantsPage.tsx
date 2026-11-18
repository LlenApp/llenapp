import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FlaskConical, Plus } from 'lucide-react'
import { z } from 'zod'
import { useAuth } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { ErrorText } from '@/components/Field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDate, formatUsd } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { OnboardingWizard } from './OnboardingWizard'
import { TenantDangerZone, TenantPeople } from './TenantDetail'

const overviewSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    is_active: z.boolean(),
    created_at: z.string(),
    members: z.coerce.number(),
    owner: z.string().nullable(),
    sales_30d: z.coerce.number(),
    usd_30d: z.coerce.number(),
    last_sale_at: z.string().nullable(),
    plan: z.enum(['base', 'pro']),
  }),
)

/** Platform admin: every company, its numbers, plan, modules and status. */
export function TenantsPage() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { setActiveTenant } = useAuth()
  const [wizard, setWizard] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null)

  const overview = useQuery({
    queryKey: ['platform-overview'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('platform_overview')
      if (error) throw error
      return overviewSchema.parse(data)
    },
  })

  const modules = useQuery({
    queryKey: ['platform-modules'],
    queryFn: async () => {
      const [all, enabled] = await Promise.all([
        supabase.from('modules').select('code, name, tier').order('sort_order'),
        supabase.from('tenant_modules').select('tenant_id, module_code, enabled'),
      ])
      if (all.error) throw all.error
      if (enabled.error) throw enabled.error
      return { all: all.data, on: new Set(enabled.data.filter((r) => r.enabled).map((r) => `${r.tenant_id}:${r.module_code}`)) }
    },
  })

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['platform-overview'] })
    queryClient.invalidateQueries({ queryKey: ['platform-modules'] })
    queryClient.invalidateQueries({ queryKey: ['my-context'] })
  }

  const toggleModule = useMutation({
    mutationFn: async (v: { tenantId: string; code: string; enabled: boolean }) => {
      const { error } = await supabase.rpc('set_tenant_module', { p_tenant_id: v.tenantId, p_module_code: v.code, p_enabled: v.enabled })
      if (error) throw error
    },
    onSettled: refresh,
  })

  const toggleActive = useMutation({
    mutationFn: async (v: { tenantId: string; active: boolean }) => {
      const { error } = await supabase.rpc('set_tenant_active', { p_tenant_id: v.tenantId, p_active: v.active })
      if (error) throw error
    },
    onSettled: refresh,
  })

  const demo = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('create_demo_tenant')
      if (error) throw error
      return data as string
    },
    onSuccess: async (tenantId) => {
      await queryClient.invalidateQueries({ queryKey: ['my-context'] })
      refresh()
      setActiveTenant(tenantId)
      navigate('/panel')
    },
  })

  const error = toggleModule.error ?? toggleActive.error ?? demo.error ?? overview.error

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="Empresas" description="Tu panel de proveedor: las empresas que usan el sistema, su plan, módulos y personas." />
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => demo.mutate()} disabled={demo.isPending}>
            <FlaskConical aria-hidden /> {demo.isPending ? 'Creando demo…' : 'Abrir demo'}
          </Button>
          <Button onClick={() => setWizard(true)}>
            <Plus aria-hidden /> Nueva empresa
          </Button>
        </div>
      </div>

      <ErrorText>{error ? toSpanishError(error) : null}</ErrorText>
      {overview.isPending && <Skeleton className="h-48" />}

      <div className="space-y-3">
        {overview.data?.map((t) => (
          <section key={t.id} className={cn('rounded-lg border bg-card', !t.is_active && 'opacity-70')}>
            <button type="button" className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left"
              onClick={() => setExpanded(expanded === t.id ? null : t.id)} aria-expanded={expanded === t.id}>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{t.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  <span className="font-mono">{t.slug}</span> · {t.owner ?? 'sin dueño'} · {t.members} personas · desde {formatDate(t.created_at.slice(0, 10))}
                </p>
              </div>
              <div className="text-right">
                <p className="text-sm">{formatUsd(t.usd_30d)}</p>
                <p className="text-xs text-muted-foreground">{t.sales_30d} ventas en 30 días</p>
              </div>
              <Badge variant={t.plan === 'pro' ? 'success' : 'secondary'}>{t.plan === 'pro' ? 'Pro' : 'Base'}</Badge>
              {!t.is_active && <Badge variant="warning">Suspendida</Badge>}
            </button>

            {expanded === t.id && (
              <div className="space-y-4 border-t px-4 py-4">
                <p className="text-xs text-muted-foreground">
                  Última venta: {t.last_sale_at ? formatDate(t.last_sale_at.slice(0, 10)) : 'ninguna'} · Portal: <span className="font-mono">/pedir/{t.slug}</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  {modules.data?.all.map((m) => {
                    const enabled = modules.data.on.has(`${t.id}:${m.code}`)
                    return (
                      <button key={m.code} type="button" aria-pressed={enabled} disabled={m.code === 'core' || toggleModule.isPending}
                        onClick={() => toggleModule.mutate({ tenantId: t.id, code: m.code, enabled: !enabled })}
                        className={cn('h-9 rounded-full border px-3.5 text-xs font-bold transition-colors disabled:cursor-not-allowed',
                          enabled ? 'border-transparent bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-secondary')}>
                        {m.name}
                      </button>
                    )
                  })}
                </div>
                <TenantPeople tenant={t} onChanged={refresh} />
                <Button size="sm" variant={t.is_active ? 'outline' : 'default'} disabled={toggleActive.isPending}
                  onClick={() => {
                    if (!t.is_active || window.confirm(`¿Suspender ${t.name}? Su personal no podrá entrar hasta que la reactives.`)) {
                      toggleActive.mutate({ tenantId: t.id, active: !t.is_active })
                    }
                  }}>
                  {t.is_active ? 'Suspender empresa' : 'Reactivar empresa'}
                </Button>
                <TenantDangerZone tenant={t} onChanged={() => { setExpanded(null); refresh() }} />
              </div>
            )}
          </section>
        ))}
      </div>

      {wizard && <OnboardingWizard onClose={() => setWizard(false)} onDone={refresh} />}
    </>
  )
}
