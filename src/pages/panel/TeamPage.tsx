import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bike, KeyRound, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { useAuth, ROLE_LABELS, type Role } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { ErrorText, Field, Select } from '@/components/Field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { createStaff } from '@/lib/staff'

const ORDER: Record<Role, number> = { owner: 0, admin: 1, seller: 2, station: 3 }

export function TeamPage() {
  const { user, membership } = useAuth()
  const tenantId = membership!.tenant_id
  const isOwner = membership!.role === 'owner'
  const [adding, setAdding] = useState(false)
  const [pinFor, setPinFor] = useState<{ id: string; name: string } | null>(null)
  const [editing, setEditing] = useState<{
    user_id: string
    role: Role
    can_dispatch: boolean
    is_active: boolean
    name: string
  } | null>(null)

  const team = useQuery({
    queryKey: ['team', tenantId],
    queryFn: async () => {
      const { data: members, error } = await supabase
        .from('tenant_members')
        .select('user_id, role, can_dispatch, is_active')
        .eq('tenant_id', tenantId)
      if (error) throw error
      const { data: profiles, error: pErr } = await supabase
        .from('profiles')
        .select('id, full_name, phone')
        .in('id', members.map((m) => m.user_id))
      if (pErr) throw pErr
      const byId = new Map(profiles.map((p) => [p.id, p]))
      return members
        .map((m) => ({ ...m, role: m.role as Role, profile: byId.get(m.user_id) }))
        .sort((a, b) => ORDER[a.role] - ORDER[b.role])
    },
  })

  return (
    <>
      <div className="mb-6 flex items-start justify-between gap-4">
        <PageHeader title="Personal" description="Quién trabaja en la empresa. El PIN identifica a cada vendedor en la laptop." />
        <Button onClick={() => setAdding(true)}>
          <Plus aria-hidden /> Agregar
        </Button>
      </div>

      <section className="rounded-lg border bg-card">
        <ErrorText>{team.isError ? toSpanishError(team.error) : null}</ErrorText>
        <ul className="divide-y">
          {team.isPending &&
            Array.from({ length: 3 }, (_, i) => (
              <li key={i} className="px-4 py-3">
                <Skeleton className="h-5 w-1/2" />
              </li>
            ))}
          {team.data?.map((m) => (
            <li key={m.user_id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{m.profile?.full_name || 'Sin nombre'}</p>
                {m.profile?.phone && <p className="text-xs text-muted-foreground">{m.profile.phone}</p>}
              </div>
              {m.can_dispatch && (
                <span className="flex items-center gap-1 text-xs text-muted-foreground" title="También reparte">
                  <Bike className="size-3.5" aria-hidden /> Reparte
                </span>
              )}
              {!m.is_active && <Badge variant="outline">Inactivo</Badge>}
              <Badge variant={m.role === 'seller' || m.role === 'station' ? 'secondary' : 'success'}>{ROLE_LABELS[m.role]}</Badge>
              {m.role !== 'station' && (m.role !== 'owner' || isOwner) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setPinFor({ id: m.user_id, name: m.profile?.full_name || 'esta persona' })}
                >
                  <KeyRound aria-hidden /> PIN
                </Button>
              )}
              {(m.role !== 'owner' || isOwner) && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Editar ${m.profile?.full_name || 'personal'}`}
                  onClick={() =>
                    setEditing({
                      user_id: m.user_id,
                      role: m.role,
                      can_dispatch: m.can_dispatch,
                      is_active: m.is_active,
                      name: m.profile?.full_name || '',
                    })
                  }
                >
                  <Pencil />
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {adding && <AddStaffDialog tenantId={tenantId} isOwner={isOwner} onClose={() => setAdding(false)} />}
      {pinFor && <PinDialog tenantId={tenantId} person={pinFor} onClose={() => setPinFor(null)} />}
      {editing && (
        <EditStaffDialog
          tenantId={tenantId}
          member={editing}
          isMe={editing.user_id === user?.user_id}
          isOwner={isOwner}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}

function AddStaffDialog({ tenantId, isOwner, onClose }: { tenantId: string; isOwner: boolean; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [role, setRole] = useState<Role>('seller')
  const [dispatch, setDispatch] = useState(false)
  const [pin, setPin] = useState('')
  const [withLogin, setWithLogin] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)

  const needsLogin = role !== 'seller' || withLogin
  const needsPin = role !== 'station'

  const save = useMutation({
    mutationFn: () =>
      createStaff({
        tenant_id: tenantId,
        full_name: name.trim(),
        role,
        can_dispatch: role === 'seller' && dispatch,
        pin: needsPin && pin ? pin : undefined,
        email: needsLogin ? email.trim() : undefined,
        password: needsLogin ? password : undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['team', tenantId] })
      onClose()
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (name.trim().length < 2) return setError('Escribe el nombre.')
    if (needsPin && pin && !/^\d{4}$/.test(pin)) return setError('El PIN son 4 números.')
    if (role === 'seller' && !withLogin && !pin) return setError('Un vendedor sin correo necesita PIN.')
    if (needsLogin && !/^\S+@\S+\.\S+$/.test(email)) return setError('Escribe un correo válido.')
    if (needsLogin && password.length < 8) return setError('La contraseña debe tener al menos 8 caracteres.')
    setError(null)
    save.mutate()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90svh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Agregar personal</DialogTitle>
          <DialogDescription>
            Los vendedores de planta solo necesitan PIN. La "estación" es la cuenta de la laptop: solo puede vender.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <Field id="st-name" label="Nombre">
            <Input id="st-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoFocus />
          </Field>
          <Field id="st-role" label="Rol">
            <Select id="st-role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
              <option value="seller">Vendedor</option>
              <option value="admin">Administrador</option>
              <option value="station">Estación (laptop de planta)</option>
              {isOwner && <option value="owner">Dueño</option>}
            </Select>
          </Field>
          {role === 'seller' && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={dispatch} onChange={(e) => setDispatch(e.target.checked)} className="size-4 accent-primary" />
              También reparte en moto
            </label>
          )}
          {needsPin && (
            <Field id="st-pin" label="PIN de 4 números" hint="Para entrar al punto de venta de la laptop.">
              <Input
                id="st-pin"
                inputMode="numeric"
                className="tracking-widest"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
              />
            </Field>
          )}
          {role === 'seller' && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={withLogin} onChange={(e) => setWithLogin(e.target.checked)} className="size-4 accent-primary" />
              También entra desde su teléfono (correo y contraseña)
            </label>
          )}
          {needsLogin && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="st-email" label="Correo">
                <Input id="st-email" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
              </Field>
              <Field id="st-pass" label="Contraseña" hint="Mínimo 8 caracteres.">
                <Input id="st-pass" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              </Field>
            </div>
          )}
          <ErrorText>{error ?? (save.isError ? (save.error as Error).message : null)}</ErrorText>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <Loader2 className="animate-spin" aria-hidden />}
              Agregar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function PinDialog({ tenantId, person, onClose }: { tenantId: string; person: { id: string; name: string }; onClose: () => void }) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('set_member_pin', { p_tenant_id: tenantId, p_user_id: person.id, p_pin: pin })
      if (error) throw error
    },
    onSuccess: () => setDone(true),
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!/^\d{4}$/.test(pin)) return setError('El PIN son 4 números.')
    setError(null)
    save.mutate()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>PIN de {person.name}</DialogTitle>
          <DialogDescription>El PIN anterior deja de funcionar. Nadie puede ver un PIN guardado, solo cambiarlo.</DialogDescription>
        </DialogHeader>
        {done ? (
          <div className="space-y-4">
            <p className="text-sm">PIN actualizado.</p>
            <div className="flex justify-end">
              <Button onClick={onClose}>Listo</Button>
            </div>
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate className="space-y-4">
            <Field id="new-pin" label="Nuevo PIN">
              <Input
                id="new-pin"
                inputMode="numeric"
                className="tracking-widest"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                autoFocus
              />
            </Field>
            <ErrorText>{error ?? (save.isError ? toSpanishError(save.error) : null)}</ErrorText>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" disabled={save.isPending}>
                Guardar
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

function EditStaffDialog({
  tenantId,
  member,
  isMe,
  isOwner,
  onClose,
}: {
  tenantId: string
  member: { user_id: string; role: Role; can_dispatch: boolean; is_active: boolean; name: string }
  isMe: boolean
  isOwner: boolean
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [name, setName] = useState(member.name)
  const [role, setRole] = useState<Role>(member.role)
  const [dispatch, setDispatch] = useState(member.can_dispatch)
  const [active, setActive] = useState(member.is_active)
  const [error, setError] = useState<string | null>(null)

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['team', tenantId] })
    queryClient.invalidateQueries({ queryKey: ['my-context'] })
  }

  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('update_staff_member', {
        p_tenant_id: tenantId,
        p_user_id: member.user_id,
        p_full_name: name.trim(),
        p_role: role,
        p_can_dispatch: role === 'station' ? false : dispatch,
        p_is_active: isMe ? true : active,
      })
      if (error) throw error
    },
    onSuccess: () => {
      refresh()
      onClose()
    },
  })

  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('remove_staff_member', {
        p_tenant_id: tenantId,
        p_user_id: member.user_id,
      })
      if (error) throw error
    },
    onSuccess: () => {
      refresh()
      onClose()
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (name.trim().length < 2) return setError('Escribe el nombre.')
    setError(null)
    save.mutate()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar personal</DialogTitle>
          <DialogDescription>
            {isMe ? 'Puedes actualizar tu nombre y si también repartes.' : 'Cambia rol, permisos o retira su acceso a la empresa.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <Field id="ed-name" label="Nombre">
            <Input id="ed-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoFocus />
          </Field>
          {!isMe && (
            <Field id="ed-role" label="Rol">
              <Select id="ed-role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
                <option value="seller">Vendedor</option>
                <option value="admin">Administrador</option>
                <option value="station">Estación (laptop de planta)</option>
                {isOwner && <option value="owner">Dueño</option>}
              </Select>
            </Field>
          )}
          {role !== 'station' && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={dispatch} onChange={(e) => setDispatch(e.target.checked)} className="size-4 accent-primary" />
              También reparte pedidos
            </label>
          )}
          {!isMe && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="size-4 accent-primary" />
              Acceso activo
            </label>
          )}
          <ErrorText>{error ?? (save.isError ? toSpanishError(save.error) : remove.isError ? toSpanishError(remove.error) : null)}</ErrorText>
          <div className="flex flex-wrap items-center justify-between gap-2">
            {!isMe ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={remove.isPending || save.isPending}
                onClick={() => {
                  if (window.confirm(`¿Quitar definitivamente a "${member.name || 'esta persona'}" de la empresa? Sus ventas pasadas se conservan.`)) {
                    remove.mutate()
                  }
                }}
              >
                <Trash2 aria-hidden /> Quitar
              </Button>
            ) : (
              <span />
            )}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" disabled={save.isPending || remove.isPending}>
                Guardar
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
