import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ExternalLink, RotateCcw, Trash2, UserMinus, UserPlus } from 'lucide-react'
import { z } from 'zod'
import { useAuth, ROLE_LABELS, type Role } from '@/auth/context'
import { ErrorText, Field } from '@/components/Field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDate } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'

export type PlatformTenant = { id: string; name: string; slug: string; is_active: boolean }

const membersSchema = z.array(
  z.object({
    user_id: z.string(),
    role: z.string(),
    can_dispatch: z.boolean(),
    is_active: z.boolean(),
    full_name: z.string(),
    email: z.string().nullable(),
    is_me: z.boolean(),
    last_sign_in_at: z.string().nullable(),
  }),
)

/** People of one company (with login emails), visible only to the platform admin. */
export function TenantPeople({ tenant, onChanged }: { tenant: PlatformTenant; onChanged: () => void }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { setActiveTenant } = useAuth()
  const [adding, setAdding] = useState(false)

  const members = useQuery({
    queryKey: ['platform-members', tenant.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('platform_tenant_members', { p_tenant_id: tenant.id })
      if (error) throw error
      return membersSchema.parse(data)
    },
  })

  const remove = useMutation({
    mutationFn: async (userId: string) => {
      const { error } = await supabase.rpc('platform_remove_member', { p_tenant_id: tenant.id, p_user_id: userId })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['platform-members', tenant.id] })
      queryClient.invalidateQueries({ queryKey: ['my-context'] })
      onChanged()
    },
  })

  const meInside = members.data?.some((m) => m.is_me)
  const hasOwner = members.data?.some((m) => m.role === 'owner' && !m.is_me)

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold">Personas</h3>
        <div className="flex gap-2">
          {meInside && (
            <Button size="sm" variant="outline" onClick={() => { setActiveTenant(tenant.id); navigate('/panel') }}>
              <ExternalLink aria-hidden /> Abrir su panel
            </Button>
          )}
          <Button size="sm" onClick={() => setAdding(true)}><UserPlus aria-hidden /> Asignar dueño</Button>
        </div>
      </div>
      {!members.isPending && !hasOwner && (
        <p className="rounded-md bg-warning-muted px-3 py-2 text-sm font-medium text-warning">
          Esta empresa no tiene dueño propio. Asígnale uno con su correo para que la maneje él.
        </p>
      )}
      <ul className="divide-y divide-border-subtle overflow-hidden rounded-md border">
        {members.isPending && <li className="p-3"><Skeleton className="h-8" /></li>}
        {members.data?.map((m) => (
          <li key={m.user_id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">
                {m.full_name || 'Sin nombre'}{m.is_me ? ' (tú)' : ''}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {m.email} · {m.last_sign_in_at ? `entró el ${formatDate(m.last_sign_in_at.slice(0, 10))}` : 'nunca ha entrado'}
              </p>
            </div>
            <Badge variant={m.role === 'owner' ? 'info' : 'secondary'}>{ROLE_LABELS[m.role as Role] ?? m.role}</Badge>
            <Button size="sm" variant="ghost" disabled={remove.isPending}
              onClick={() => {
                const who = m.is_me ? 'tu acceso' : `el acceso de ${m.full_name || m.email}`
                if (window.confirm(`¿Quitar ${who} a ${tenant.name}? Su cuenta sigue existiendo; solo deja de ver esta empresa.`)) remove.mutate(m.user_id)
              }}>
              <UserMinus aria-hidden /> Quitar
            </Button>
          </li>
        ))}
        {members.data?.length === 0 && <li className="px-3 py-4 text-center text-sm text-muted-foreground">Nadie tiene acceso.</li>}
      </ul>
      <ErrorText>{members.isError ? toSpanishError(members.error) : remove.isError ? toSpanishError(remove.error) : null}</ErrorText>
      {adding && (
        <AddOwnerDialog tenant={tenant} onClose={() => setAdding(false)}
          onDone={() => { queryClient.invalidateQueries({ queryKey: ['platform-members', tenant.id] }); onChanged() }} />
      )}
    </div>
  )
}

function AddOwnerDialog({ tenant, onClose, onDone }: { tenant: PlatformTenant; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ name: '', email: '', password: '' })
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke<{ owner_id?: string; error?: string }>('add-owner', {
        body: { tenant_id: tenant.id, full_name: f.name.trim(), email: f.email.trim(), password: f.password },
      })
      if (error) {
        const ctx = (error as { context?: Response }).context
        const body = ctx && typeof ctx.json === 'function' ? ((await ctx.json().catch(() => null)) as { error?: string } | null) : null
        throw new Error(body?.error ?? 'No se pudo crear la cuenta. Revisa tu conexión.')
      }
      if (!data?.owner_id) throw new Error(data?.error ?? 'No se pudo crear la cuenta')
    },
    onSuccess: () => {
      onDone()
      onClose()
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (f.name.trim().length < 2) return setError('Escribe el nombre del dueño.')
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) return setError('Escribe un correo válido.')
    if (f.password.length < 8) return setError('La contraseña temporal debe tener al menos 8 caracteres.')
    setError(null)
    save.mutate()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Dueño de {tenant.name}</DialogTitle>
          <DialogDescription>
            Se crea su cuenta con una contraseña temporal. Dásela en persona o por llamada; al entrar la cambia en "Cambiar contraseña".
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="space-y-3">
          <Field id="ao-name" label="Nombre"><Input id="ao-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={120} autoFocus /></Field>
          <Field id="ao-email" label="Correo"><Input id="ao-email" type="email" autoComplete="off" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} maxLength={120} /></Field>
          <Field id="ao-pass" label="Contraseña temporal" hint="Mínimo 8 caracteres">
            <Input id="ao-pass" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} maxLength={72} />
          </Field>
          <ErrorText>{error ?? (save.isError ? (save.error as Error).message : null)}</ErrorText>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={save.isPending}>Crear dueño</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Reset (wipe data and configuration) or delete a company. The slug must be typed. */
export function TenantDangerZone({ tenant, onChanged }: { tenant: PlatformTenant; onChanged: () => void }) {
  const [mode, setMode] = useState<'reset' | 'delete' | null>(null)
  return (
    <div className="space-y-2 rounded-md border border-destructive/30 p-3">
      <h3 className="text-sm font-bold text-destructive">Zona de peligro</h3>
      <p className="text-xs text-muted-foreground">No se puede deshacer. El respaldo diario guarda la copia del día anterior.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="destructive" onClick={() => setMode('reset')}><RotateCcw aria-hidden /> Reiniciar datos</Button>
        <Button size="sm" variant="destructive" onClick={() => setMode('delete')}><Trash2 aria-hidden /> Eliminar empresa</Button>
      </div>
      {mode && <ConfirmPurgeDialog tenant={tenant} mode={mode} onClose={() => setMode(null)} onDone={onChanged} />}
    </div>
  )
}

const COUNT_LABELS: Record<string, string> = { sales: 'ventas', orders: 'pedidos', customers: 'clientes', products: 'productos', tanks: 'tanques', audit: 'registros de auditoría' }

function ConfirmPurgeDialog({ tenant, mode, onClose, onDone }: { tenant: PlatformTenant; mode: 'reset' | 'delete'; onClose: () => void; onDone: () => void }) {
  const queryClient = useQueryClient()
  const [typed, setTyped] = useState('')
  const [result, setResult] = useState<Record<string, number> | null>(null)
  const run = useMutation({
    mutationFn: async () => {
      const fn = mode === 'reset' ? 'platform_reset_tenant' : 'platform_delete_tenant'
      const { data, error } = await supabase.rpc(fn, { p_tenant_id: tenant.id, p_confirm_slug: typed })
      if (error) throw error
      return data as Record<string, number>
    },
    onSuccess: (data) => {
      setResult(data)
      queryClient.invalidateQueries()
      onDone()
    },
  })
  const ok = typed.trim().toLowerCase() === tenant.slug

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{mode === 'reset' ? `Reiniciar ${tenant.name}` : `Eliminar ${tenant.name}`}</DialogTitle>
          <DialogDescription>
            {mode === 'reset'
              ? 'Borra ventas, pedidos, clientes, caja, agua, productos, tanques, zonas, plantillas, tasas, calidad y auditoría. La numeración vuelve a 1. Se conservan la empresa, sus módulos y sus personas.'
              : 'Borra la empresa completa con todos sus datos y quita el acceso a todas sus personas. Las cuentas siguen existiendo.'}
          </DialogDescription>
        </DialogHeader>
        {result ? (
          <div className="space-y-3">
            <p className="rounded-md bg-success-muted px-3 py-2 text-sm font-medium text-success">
              Listo. Se borraron {Object.entries(result).map(([k, v]) => `${v} ${COUNT_LABELS[k] ?? k}`).join(', ')}.
            </p>
            <div className="flex justify-end"><Button onClick={onClose}>Cerrar</Button></div>
          </div>
        ) : (
          <>
            <Field id="purge-slug" label={`Escribe ${tenant.slug} para confirmar`}>
              <Input id="purge-slug" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
            </Field>
            <ErrorText>{run.isError ? toSpanishError(run.error) : null}</ErrorText>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={onClose}>Volver</Button>
              <Button variant="destructive" disabled={!ok || run.isPending} onClick={() => run.mutate()}>
                {mode === 'reset' ? 'Reiniciar datos' : 'Eliminar empresa'}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
