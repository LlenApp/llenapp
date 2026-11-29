import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Pencil, Plus, Trash2 } from 'lucide-react'
import { useAuth } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { ErrorText, Field } from '@/components/Field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDate, formatDateTime, parseAmount } from '@/lib/format'
import { useMaintenanceTasks, type MaintenanceTask } from '@/lib/queries'
import { smartDeleteMaintenanceTask, smartVoidQualityCheck } from '@/lib/smart-delete'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { dueInfo } from '@/lib/quality'

// Reference ranges for purified drinking water (alerts only, never blocks).
const LIMITS = { tdsMax: 50, phMin: 6.5, phMax: 8.5, chlorineMax: 0.5 }
const dec = (n: number) => new Intl.NumberFormat('es-VE', { maximumFractionDigits: 2 }).format(n)


/** Water quality checks and periodic maintenance (Pro module "quality"). */
export function QualityPage() {
  const { membership } = useAuth()
  const tenantId = membership!.tenant_id
  const canManage = membership!.role === 'owner' || membership!.role === 'admin'
  const queryClient = useQueryClient()

  const checks = useQuery({
    queryKey: ['quality-checks', tenantId],
    queryFn: async () => {
      const [rows, voids] = await Promise.all([
        supabase
          .from('quality_checks')
          .select('id, point, tds_ppm, ph, chlorine_ppm, notes, created_at')
          .eq('tenant_id', tenantId)
          .order('id', { ascending: false })
          .limit(40),
        supabase
          .from('quality_check_voids')
          .select('check_id')
          .eq('tenant_id', tenantId),
      ])
      if (rows.error) throw rows.error
      const hidden = new Set((voids.data ?? []).map((v) => Number(v.check_id)))
      return rows.data.filter((c) => !hidden.has(Number(c.id))).slice(0, 30)
    },
  })

  const tasks = useMaintenanceTasks(tenantId)
  const [editingTask, setEditingTask] = useState<MaintenanceTask | null>(null)
  const [showArchived, setShowArchived] = useState(false)

  const done = useMutation({
    mutationFn: async (taskId: string) => {
      const { error } = await supabase.rpc('complete_maintenance', { p_task_id: taskId })
      if (error) throw error
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['maintenance', tenantId] }),
  })

  const deleteCheck = useMutation({
    mutationFn: (checkId: number) => smartVoidQualityCheck(tenantId, checkId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['quality-checks', tenantId] }),
  })

  const allTasks = tasks.data ?? []
  const active = allTasks.filter((t) => t.is_active)
  const archived = allTasks.filter((t) => !t.is_active)
  // Fixed order on purpose: re-sorting after a tap could put another task under the finger.
  const sorted = showArchived ? allTasks : active

  return (
    <>
      <PageHeader title="Calidad y mantenimiento" description="Controles del agua y tareas periódicas de la planta." />

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3">
          <CheckForm tenantId={tenantId} />
          <div className="rounded-2xl border border-border/80 bg-card overflow-hidden">
            <h2 className="border-b border-border/60 px-5 py-3.5 text-base font-bold font-display">Últimos controles</h2>
            <ul className="divide-y divide-border/50">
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
                      <div className="flex items-center gap-1.5">
                        {alerts.length ? <Badge variant="warning">{alerts.join(' · ')}</Badge> : <Badge variant="success">Bien</Badge>}
                        {canManage && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Eliminar control"
                            disabled={deleteCheck.isPending}
                            onClick={() => {
                              if (window.confirm('¿Eliminar este registro de control?')) deleteCheck.mutate(Number(c.id))
                            }}
                          >
                            <Trash2 />
                          </Button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {[tds !== null && `TDS ${dec(tds)} ppm`, ph !== null && `pH ${dec(ph)}`, cl !== null && `Cloro ${dec(cl)} ppm`].filter(Boolean).join(' · ')}
                    </p>
                    <p className="text-xs text-muted-foreground">{formatDateTime(c.created_at)}{c.notes ? ` · ${c.notes}` : ''}</p>
                  </li>
                )
              })}
              {checks.data?.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted-foreground">Sin controles todavía.</li>}
            </ul>
          </div>
          <p className="text-xs text-muted-foreground">
            Referencia: TDS ≤ {dec(LIMITS.tdsMax)} ppm, pH entre {dec(LIMITS.phMin)} y {dec(LIMITS.phMax)}, cloro residual ≤ {dec(LIMITS.chlorineMax)} ppm.
          </p>
        </section>

        <section className="space-y-3">
          <div className="rounded-lg border bg-card">
            <h2 className="border-b px-4 py-3 text-base font-bold">Mantenimiento</h2>
            <ErrorText>{done.isError ? toSpanishError(done.error) : null}</ErrorText>
            <ul className="divide-y">
              {tasks.isPending && <li className="px-4 py-3"><Skeleton className="h-10" /></li>}
              {sorted.map((t) => {
                const due = dueInfo(t.last_done_at, t.every_days)
                return (
                  <li key={t.id} className="flex items-center gap-2 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className={cn('text-sm font-medium', !t.is_active && 'text-muted-foreground line-through')}>
                        {t.equipment} {!t.is_active && <Badge variant="secondary" className="ml-1">Archivada</Badge>}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {t.task} · cada {t.every_days} días
                        {t.last_done_at ? ` · última ${formatDate(t.last_done_at.slice(0, 10))}` : ''}
                      </p>
                      {t.is_active && <p className={cn('text-xs', due.overdue ? 'text-warning' : 'text-muted-foreground')}>{due.label}</p>}
                    </div>
                    {canManage && (
                      <Button variant="ghost" size="icon-sm" aria-label={`Editar ${t.equipment}`} onClick={() => setEditingTask(t)}>
                        <Pencil />
                      </Button>
                    )}
                    {t.is_active && (
                      <Button size="sm" variant={due.overdue ? 'default' : 'outline'} disabled={done.isPending}
                        onClick={() => done.mutate(t.id)}>
                        <Check aria-hidden /> Hecho
                      </Button>
                    )}
                  </li>
                )
              })}
              {tasks.data && sorted.length === 0 && (
                <li className="px-4 py-6 text-center text-sm text-muted-foreground">No hay tareas activas.</li>
              )}
            </ul>
          </div>
          {archived.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setShowArchived((s) => !s)}>
              {showArchived ? 'Ocultar archivadas' : `Ver tareas archivadas (${archived.length})`}
            </Button>
          )}
          {canManage && <AddTask tenantId={tenantId} />}
        </section>
      </div>
      {editingTask && <EditTaskDialog tenantId={tenantId} task={editingTask} onClose={() => setEditingTask(null)} />}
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
      <h2 className="text-base font-bold">Registrar control</h2>
      <Field id="q-point" label="Punto de muestra">
        <Input id="q-point" value={f.point} onChange={(e) => setF({ ...f, point: e.target.value })} maxLength={60} />
      </Field>
      <div className="grid grid-cols-3 gap-2">
        <Field id="q-tds" label="TDS (ppm)"><Input id="q-tds" inputMode="decimal" className="tabular-nums" value={f.tds} onChange={(e) => setF({ ...f, tds: e.target.value })} /></Field>
        <Field id="q-ph" label="pH"><Input id="q-ph" inputMode="decimal" className="tabular-nums" value={f.ph} onChange={(e) => setF({ ...f, ph: e.target.value })} /></Field>
        <Field id="q-cl" label="Cloro (ppm)"><Input id="q-cl" inputMode="decimal" className="tabular-nums" value={f.cl} onChange={(e) => setF({ ...f, cl: e.target.value })} /></Field>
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
      <h2 className="text-base font-bold">Nueva tarea</h2>
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_6rem]">
        <Input aria-label="Equipo" placeholder="Equipo" value={f.equipment} onChange={(e) => setF({ ...f, equipment: e.target.value })} maxLength={60} />
        <Input aria-label="Tarea" placeholder="Qué hacer" value={f.task} onChange={(e) => setF({ ...f, task: e.target.value })} maxLength={120} />
        <Input aria-label="Cada cuántos días" placeholder="Días" inputMode="numeric" className="tabular-nums" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value.replace(/\D/g, '') })} />
      </div>
      <ErrorText>{save.isError ? toSpanishError(save.error) : null}</ErrorText>
      <Button type="submit" variant="outline" size="sm" disabled={!valid || save.isPending}><Plus aria-hidden /> Agregar</Button>
    </form>
  )
}

function EditTaskDialog({ tenantId, task, onClose }: { tenantId: string; task: MaintenanceTask; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [f, setF] = useState({
    equipment: task.equipment,
    task: task.task,
    days: String(task.every_days),
    is_active: task.is_active,
  })
  const [error, setError] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('maintenance_tasks')
        .update({
          equipment: f.equipment.trim(),
          task: f.task.trim(),
          every_days: Number(f.days),
          is_active: f.is_active,
        })
        .eq('id', task.id)
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['maintenance', tenantId] })
      onClose()
    },
  })

  const remove = useMutation({
    mutationFn: () => smartDeleteMaintenanceTask(task.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['maintenance', tenantId] })
      onClose()
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (f.equipment.trim().length < 2 || f.task.trim().length < 2) return setError('Completa el equipo y la tarea.')
    const d = Number(f.days)
    if (!Number.isInteger(d) || d < 1 || d > 730) return setError('Los días van de 1 a 730.')
    setError(null)
    save.mutate()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar tarea</DialogTitle>
          <DialogDescription>Ajusta su frecuencia o elimínala si ya no aplica.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="space-y-3">
          <Field id="et-eq" label="Equipo"><Input id="et-eq" value={f.equipment} onChange={(e) => setF({ ...f, equipment: e.target.value })} maxLength={60} /></Field>
          <Field id="et-tk" label="Tarea"><Input id="et-tk" value={f.task} onChange={(e) => setF({ ...f, task: e.target.value })} maxLength={120} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field id="et-dy" label="Cada cuántos días">
              <Input id="et-dy" inputMode="numeric" className="tabular-nums" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value.replace(/\D/g, '') })} />
            </Field>
            <label className="flex items-end gap-2 pb-2 text-sm">
              <input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} className="size-4 accent-primary" />
              Tarea activa
            </label>
          </div>
          <ErrorText>{error ?? (save.isError ? toSpanishError(save.error) : remove.isError ? toSpanishError(remove.error) : null)}</ErrorText>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={remove.isPending || save.isPending}
              onClick={() => {
                if (window.confirm(`¿Eliminar la tarea "${task.equipment}"? Si ya tiene mantenimientos registrados, quedará archivada.`)) {
                  remove.mutate()
                }
              }}
            >
              <Trash2 aria-hidden /> Eliminar
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
              <Button type="submit" disabled={save.isPending || remove.isPending}>Guardar</Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
