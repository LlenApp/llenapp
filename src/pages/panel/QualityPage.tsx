import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Plus } from 'lucide-react'
import { useAuth } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { ErrorText, Field } from '@/components/Field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDate, formatDateTime, parseAmount } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { cn } from '@/lib/utils'

// Reference ranges for purified drinking water (alerts only, never blocks).
const LIMITS = { tdsMax: 50, phMin: 6.5, phMax: 8.5, chlorineMax: 0.5 }

const DAY = 86_400_000

export function dueInfo(lastDoneAt: string | null, everyDays: number) {
  if (!lastDoneAt) return { days: -1, label: 'Nunca registrada', overdue: true }
  const next = new Date(lastDoneAt).getTime() + everyDays * DAY
  const days = Math.ceil((next - Date.now()) / DAY)
  if (days < 0) return { days, label: `Vencida hace ${-days} día(s)`, overdue: true }
  if (days === 0) return { days, label: 'Toca hoy', overdue: true }
  return { days, label: `En ${days} día(s)`, overdue: false }
}

/** Water quality checks and periodic maintenance (Pro module "quality"). */
export function QualityPage() {
  const { membership } = useAuth()
  const tenantId = membership!.tenant_id
  const canManage = membership!.role === 'owner' || membership!.role === 'admin'
  const queryClient = useQueryClient()

  const checks = useQuery({
    queryKey: ['quality-checks', tenantId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('quality_checks')
        .select('id, point, tds_ppm, ph, chlorine_ppm, notes, created_at')
        .eq('tenant_id', tenantId)
        .order('id', { ascending: false })
        .limit(30)
      if (error) throw error
      return data
    },
  })

  const tasks = useQuery({
    queryKey: ['maintenance', tenantId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('maintenance_tasks')
        .select('id, equipment, task, every_days, last_done_at, is_active')
        .eq('tenant_id', tenantId)
        .order('sort_order')
      if (error) throw error
      return data
    },
  })

  const done = useMutation({
    mutationFn: async (taskId: string) => {
      const { error } = await supabase.rpc('complete_maintenance', { p_task_id: taskId })
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['maintenance', tenantId] }),
  })

  const active = (tasks.data ?? []).filter((t) => t.is_active)
  const sorted = [...active].sort((a, b) => dueInfo(a.last_done_at, a.every_days).days - dueInfo(b.last_done_at, b.every_days).days)

  return (
    <>
      <PageHeader title="Calidad y mantenimiento" description="Controles del agua y tareas periódicas de la planta." />

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3">
          <CheckForm tenantId={tenantId} />
          <div className="rounded-lg border bg-card">
            <h2 className="border-b px-4 py-3 text-sm font-semibold">Últimos controles</h2>
            <ul className="divide-y">
              {checks.isPending && <li className="px-4 py-3"><Skeleton className="h-10" /></li>}
              {checks.data?.map((c) => {
                const tds = c.tds_ppm === null ? null : Number(c.tds_ppm)
                const ph = c.ph === null ? null : Number(c.ph)
                const cl = c.chlorine_ppm === null ? null : Number(c.chlorine_ppm)
                const alerts = [
                  tds !== null && tds > LIMITS.tdsMax && 'TDS alto',
                  ph !== null && (ph < LIMITS.phMin || ph > LIMITS.phMax) && 'pH fuera de rango',
                  cl !== null && cl > LIMITS.chlorineMax && 'Cloro alto',
                ].filter(Boolean) as string[]
                return (
                  <li key={c.id} className="px-4 py-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{c.point}</span>
                      {alerts.length ? <Badge variant="warning">{alerts.join(' · ')}</Badge> : <Badge variant="success">Bien</Badge>}
                    </div>
                    <p className="font-mono text-xs text-muted-foreground">
                      {[tds !== null && `TDS ${tds} ppm`, ph !== null && `pH ${ph}`, cl !== null && `Cloro ${cl} ppm`].filter(Boolean).join(' · ')}
                    </p>
                    <p className="text-xs text-muted-foreground">{formatDateTime(c.created_at)}{c.notes ? ` · ${c.notes}` : ''}</p>
                  </li>
                )
              })}
              {checks.data?.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">Sin controles todavía.</li>}
            </ul>
          </div>
          <p className="text-xs text-muted-foreground">
            Referencia: TDS ≤ {LIMITS.tdsMax} ppm, pH entre {LIMITS.phMin} y {LIMITS.phMax}, cloro residual ≤ {LIMITS.chlorineMax} ppm.
          </p>
        </section>

        <section className="space-y-3">
          <div className="rounded-lg border bg-card">
            <h2 className="border-b px-4 py-3 text-sm font-semibold">Mantenimiento</h2>
            <ErrorText>{done.isError ? toSpanishError(done.error) : null}</ErrorText>
            <ul className="divide-y">
              {tasks.isPending && <li className="px-4 py-3"><Skeleton className="h-10" /></li>}
              {sorted.map((t) => {
                const due = dueInfo(t.last_done_at, t.every_days)
                return (
                  <li key={t.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{t.equipment}</p>
                      <p className="text-xs text-muted-foreground">
                        {t.task} · cada {t.every_days} días
                        {t.last_done_at ? ` · última ${formatDate(t.last_done_at.slice(0, 10))}` : ''}
                      </p>
                      <p className={cn('text-xs', due.overdue ? 'text-warning' : 'text-muted-foreground')}>{due.label}</p>
                    </div>
                    <Button size="sm" variant={due.overdue ? 'default' : 'outline'} disabled={done.isPending}
                      onClick={() => done.mutate(t.id)}>
                      <Check aria-hidden /> Hecho
                    </Button>
                  </li>
                )
              })}
            </ul>
          </div>
          {canManage && <AddTask tenantId={tenantId} />}
        </section>
      </div>
    </>
  )
}

function CheckForm({ tenantId }: { tenantId: string }) {
  const queryClient = useQueryClient()
  const [f, setF] = useState({ point: 'Salida de llenado', tds: '', ph: '', cl: '', notes: '' })
  const [error, setError] = useState<string | null>(null)
  const num = (v: string) => (v.trim() ? parseAmount(v) : null)

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('quality_checks').insert({
        tenant_id: tenantId,
        point: f.point.trim(),
        tds_ppm: num(f.tds),
        ph: num(f.ph),
        chlorine_ppm: num(f.cl),
        notes: f.notes.trim() || null,
      })
      if (error) throw error
    },
    onSuccess: () => {
      setF((s) => ({ ...s, tds: '', ph: '', cl: '', notes: '' }))
      queryClient.invalidateQueries({ queryKey: ['quality-checks', tenantId] })
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const values = [num(f.tds), num(f.ph), num(f.cl)]
    if (f.point.trim().length < 2) return setError('Escribe dónde tomaste la muestra.')
    if (values.every((v) => v === null)) return setError('Escribe al menos una medición.')
    if (values.some((v) => v !== null && (!Number.isFinite(v) || v < 0))) return setError('Revisa los números.')
    if (num(f.ph) !== null && num(f.ph)! > 14) return setError('El pH va de 0 a 14.')
    setError(null)
    save.mutate()
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3 rounded-lg border bg-card p-4">
      <h2 className="text-sm font-semibold">Registrar control</h2>
      <Field id="q-point" label="Punto de muestra">
        <Input id="q-point" value={f.point} onChange={(e) => setF({ ...f, point: e.target.value })} maxLength={60} />
      </Field>
      <div className="grid grid-cols-3 gap-2">
        <Field id="q-tds" label="TDS (ppm)"><Input id="q-tds" inputMode="decimal" className="font-mono" value={f.tds} onChange={(e) => setF({ ...f, tds: e.target.value })} /></Field>
        <Field id="q-ph" label="pH"><Input id="q-ph" inputMode="decimal" className="font-mono" value={f.ph} onChange={(e) => setF({ ...f, ph: e.target.value })} /></Field>
        <Field id="q-cl" label="Cloro (ppm)"><Input id="q-cl" inputMode="decimal" className="font-mono" value={f.cl} onChange={(e) => setF({ ...f, cl: e.target.value })} /></Field>
      </div>
      <Field id="q-notes" label="Nota (opcional)">
        <Input id="q-notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={300} />
      </Field>
      <ErrorText>{error ?? (save.isError ? toSpanishError(save.error) : null)}</ErrorText>
      <Button type="submit" disabled={save.isPending}>Guardar control</Button>
    </form>
  )
}

function AddTask({ tenantId }: { tenantId: string }) {
  const queryClient = useQueryClient()
  const [f, setF] = useState({ equipment: '', task: '', days: '' })
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('maintenance_tasks').insert({
        tenant_id: tenantId, equipment: f.equipment.trim(), task: f.task.trim(), every_days: Number(f.days),
      })
      if (error) throw error
    },
    onSuccess: () => {
      setF({ equipment: '', task: '', days: '' })
      queryClient.invalidateQueries({ queryKey: ['maintenance', tenantId] })
    },
  })
  const valid = f.equipment.trim().length >= 2 && f.task.trim().length >= 2 && Number(f.days) >= 1 && Number(f.days) <= 730

  return (
    <form className="space-y-2 rounded-lg border bg-card p-4" onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate() }}>
      <h2 className="text-sm font-semibold">Nueva tarea</h2>
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_6rem]">
        <Input aria-label="Equipo" placeholder="Equipo" value={f.equipment} onChange={(e) => setF({ ...f, equipment: e.target.value })} maxLength={60} />
        <Input aria-label="Tarea" placeholder="Qué hacer" value={f.task} onChange={(e) => setF({ ...f, task: e.target.value })} maxLength={120} />
        <Input aria-label="Cada cuántos días" placeholder="Días" inputMode="numeric" className="font-mono" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value.replace(/\D/g, '') })} />
      </div>
      <ErrorText>{save.isError ? toSpanishError(save.error) : null}</ErrorText>
      <Button type="submit" variant="outline" size="sm" disabled={!valid || save.isPending}><Plus aria-hidden /> Agregar</Button>
    </form>
  )
}
