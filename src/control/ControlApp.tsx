import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ExternalLink, KeyRound, Loader2, LogOut, Plus, RotateCcw, ShieldCheck, Trash2, UserMinus, UserPlus } from 'lucide-react'
import { ROLE_LABELS, type Role } from '@/auth/context'
import { ErrorText, Field, Select } from '@/components/Field'
import { Logo } from '@/components/Logo'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDate, formatUsd } from '@/lib/format'
import { cn } from '@/lib/utils'
import { callControl, readControlSession, saveControlSession, type ControlCredentials } from './api'
import { ControlWizard } from './ControlWizard'

type ControlTenant = {
  id: string
  name: string
  slug: string
  is_active: boolean
  created_at: string
  legal_name: string | null
  tax_id: string | null
  phone: string | null
  license: {
    status: 'active' | 'warning' | 'suspended'
    message: string | null
    due: string | null
    updated_at: string | null
  }
  modules: string[]
  members: number
  owner: { name: string; email: string } | null
  sales_30d: number
  usd_30d: number
  orders_30d: number
  customers: number
  last_sale_at: string | null
  last_login_at: string | null
}

type ModuleDef = { code: string; name: string; tier: string }

type OverviewData = { tenants: ControlTenant[]; modules: ModuleDef[] }

type MemberRow = {
  user_id: string
  role: string
  can_dispatch: boolean
  is_active: boolean
  full_name: string
  email: string | null
  last_sign_in_at: string | null
}

const LICENSE_BADGE: Record<ControlTenant['license']['status'], { label: string; variant: 'success' | 'warning' | 'destructive' }> = {
  active: { label: 'Activa', variant: 'success' },
  warning: { label: 'Por vencer', variant: 'warning' },
  suspended: { label: 'Suspendida', variant: 'destructive' },
}

export function ControlApp() {
  const [creds, setCreds] = useState<ControlCredentials | null>(readControlSession)
  const queryClient = useQueryClient()

  if (!creds) {
    return (
      <UnlockControl
        onUnlocked={(c) => {
          saveControlSession(c)
          setCreds(c)
        }}
      />
    )
  }

  return (
    <ControlDashboard
      creds={creds}
      onSignOut={() => {
        saveControlSession(null)
        queryClient.clear()
        setCreds(null)
      }}
    />
  )
}

function UnlockControl({ onUnlocked }: { onUnlocked: (c: ControlCredentials) => void }) {
  const envUrl = import.meta.env.VITE_SUPABASE_URL ? new URL(import.meta.env.VITE_SUPABASE_URL).origin : ''
  const envAnon = import.meta.env.VITE_SUPABASE_ANON_KEY ?? ''
  const [supabaseUrl, setSupabaseUrl] = useState(envUrl)
  const [anonKey, setAnonKey] = useState(envAnon)
  const [clientOrigin, setClientOrigin] = useState(() =>
    typeof window !== 'undefined' && window.location.hostname.endsWith('.pages.dev')
      ? 'https://llenapp.pages.dev'
      : 'https://llenapp.com',
  )
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!supabaseUrl.trim() || !anonKey.trim()) return setError('Completa la URL y clave pública de Supabase.')
    if (secret.trim().length < 16) return setError('La clave maestra debe tener al menos 16 caracteres.')
    setBusy(true)
    setError(null)
    const candidate: ControlCredentials = {
      supabaseUrl: supabaseUrl.trim(),
      anonKey: anonKey.trim(),
      secret: secret.trim(),
      clientOrigin: clientOrigin.trim() || 'https://llenapp.com',
    }
    try {
      await callControl(candidate, { action: 'overview' })
      onUnlocked(candidate)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-svh items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <Logo name="Llenapp · Control" />
          <Badge variant="info"><ShieldCheck className="mr-1 size-3.5" aria-hidden /> Proveedor</Badge>
        </div>
        <form onSubmit={onSubmit} noValidate className="space-y-4 rounded-lg border bg-card p-6 shadow-e1">
          <p className="text-sm text-muted-foreground">
            Portal exclusivo del proveedor. La clave maestra solo vive en la memoria de esta pestaña y firma cada petición con HMAC-SHA256.
          </p>
          <Field id="c-secret" label="Clave maestra (CONTROL_SECRET)">
            <Input
              id="c-secret"
              type="password"
              autoComplete="current-password"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              autoFocus
            />
          </Field>
          <Field id="c-origin" label="Dominio principal de clientes" hint="Para generar los enlaces de acceso y pedidos">
            <Input id="c-origin" className="font-mono text-xs" value={clientOrigin} onChange={(e) => setClientOrigin(e.target.value)} />
          </Field>
          <details className="text-xs">
            <summary className="cursor-pointer font-semibold text-muted-foreground">Proyecto Supabase conectado</summary>
            <div className="mt-3 space-y-3">
              <Field id="c-url" label="Supabase URL">
                <Input id="c-url" className="font-mono text-xs" value={supabaseUrl} onChange={(e) => setSupabaseUrl(e.target.value)} />
              </Field>
              <Field id="c-anon" label="Publishable / Anon Key">
                <Input id="c-anon" className="font-mono text-xs" value={anonKey} onChange={(e) => setAnonKey(e.target.value)} />
              </Field>
            </div>
          </details>
          <ErrorText>{error}</ErrorText>
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <KeyRound aria-hidden />}
            Entrar al control
          </Button>
        </form>
      </div>
    </div>
  )
}

function ControlDashboard({ creds, onSignOut }: { creds: ControlCredentials; onSignOut: () => void }) {
  const queryClient = useQueryClient()
  const [wizard, setWizard] = useState(false)
  const [expanded, setExpanded] = useState<string | null>(null)

  const overview = useQuery({
    queryKey: ['control-overview'],
    queryFn: () => callControl<OverviewData>(creds, { action: 'overview' }),
  })

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['control-overview'] })

  const tenants = overview.data?.tenants ?? []
  const modules = overview.data?.modules ?? []
  const totalUsd30d = tenants.reduce((s, t) => s + Number(t.usd_30d), 0)

  return (
    <div className="min-h-svh">
      <header className="sticky top-0 z-10 border-b bg-card px-4 py-3 md:px-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <Logo name="Llenapp · Control" />
          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <ThemeToggle />
            </div>
            <Button onClick={() => setWizard(true)}>
              <Plus aria-hidden /> Nueva empresa
            </Button>
            <Button variant="ghost" size="sm" onClick={onSignOut}>
              <LogOut aria-hidden /> Salir
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 md:px-8">
        <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard label="Empresas" value={String(tenants.length)} />
          <StatCard label="Activas" value={String(tenants.filter((t) => t.license.status === 'active').length)} />
          <StatCard label="Por vencer / Suspendidas" value={`${tenants.filter((t) => t.license.status === 'warning').length} / ${tenants.filter((t) => t.license.status === 'suspended').length}`} />
          <StatCard label="Facturado clientes (30d)" value={formatUsd(totalUsd30d)} />
        </section>

        <ErrorText>{overview.isError ? (overview.error as Error).message : null}</ErrorText>
        {overview.isPending && <Skeleton className="h-48" />}

        <div className="space-y-3">
          {tenants.map((t) => {
            const lic = LICENSE_BADGE[t.license.status]
            const isOpen = expanded === t.id
            return (
              <section key={t.id} className={cn('rounded-lg border bg-card', t.license.status === 'suspended' && 'opacity-80')}>
                <button
                  type="button"
                  onClick={() => setExpanded(isOpen ? null : t.id)}
                  aria-expanded={isOpen}
                  className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 text-left hover:bg-secondary/50"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{t.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      <span className="font-mono">/{t.slug}</span>
                      {' · '}
                      {t.owner ? `${t.owner.name || t.owner.email} (${t.owner.email})` : 'sin dueño'}
                      {' · '}
                      {t.members} persona(s) · {t.customers} cliente(s)
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold tabular-nums">{formatUsd(Number(t.usd_30d))}</p>
                    <p className="text-xs text-muted-foreground">{t.sales_30d} ventas · {t.orders_30d} pedidos (30d)</p>
                  </div>
                  <Badge variant={lic.variant}>{lic.label}</Badge>
                </button>

                {isOpen && (
                  <TenantExpanded
                    creds={creds}
                    tenant={t}
                    modules={modules}
                    onChanged={refresh}
                    onDeleted={() => {
                      setExpanded(null)
                      refresh()
                    }}
                  />
                )}
              </section>
            )
          })}
          {!overview.isPending && tenants.length === 0 && (
            <p className="rounded-lg border bg-card p-8 text-center text-sm text-muted-foreground">
              Aún no hay empresas registradas. Crea la primera con "Nueva empresa".
            </p>
          )}
        </div>
      </main>

      {wizard && <ControlWizard creds={creds} onClose={() => setWizard(false)} onDone={refresh} />}
    </div>
  )
}

function StatCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <p className="text-xs font-semibold text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-extrabold tabular-nums">{value}</p>
    </div>
  )
}

function TenantExpanded({
  creds,
  tenant,
  modules,
  onChanged,
  onDeleted,
}: {
  creds: ControlCredentials
  tenant: ControlTenant
  modules: ModuleDef[]
  onChanged: () => void
  onDeleted: () => void
}) {
  const [licStatus, setLicStatus] = useState<ControlTenant['license']['status']>(tenant.license.status)
  const [licDue, setLicDue] = useState(tenant.license.due ?? '')
  const [licMsg, setLicMsg] = useState(tenant.license.message ?? '')
  const [addingOwner, setAddingOwner] = useState(false)
  const [purgeMode, setPurgeMode] = useState<'reset' | 'delete' | null>(null)

  const members = useQuery({
    queryKey: ['control-members', tenant.id],
    queryFn: () => callControl<{ members: MemberRow[] }>(creds, { action: 'members', tenant_id: tenant.id }),
  })

  const toggleMod = useMutation({
    mutationFn: (v: { code: string; enabled: boolean }) =>
      callControl(creds, { action: 'set_module', tenant_id: tenant.id, module_code: v.code, enabled: v.enabled }),
    onSuccess: onChanged,
  })

  const saveLicense = useMutation({
    mutationFn: () =>
      callControl(creds, {
        action: 'set_license',
        tenant_id: tenant.id,
        status: licStatus,
        due: licDue || null,
        message: licMsg.trim() || null,
      }),
    onSuccess: onChanged,
  })

  const removeMember = useMutation({
    mutationFn: (userId: string) => callControl(creds, { action: 'remove_member', tenant_id: tenant.id, user_id: userId }),
    onSuccess: () => {
      members.refetch()
      onChanged()
    },
  })

  const base = creds.clientOrigin.replace(/\/+$/, '')

  return (
    <div className="space-y-5 border-t px-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          Creada: {formatDate(tenant.created_at.slice(0, 10))}
          {' · '}Última venta: {tenant.last_sale_at ? formatDate(tenant.last_sale_at.slice(0, 10)) : 'ninguna'}
          {' · '}Último acceso: {tenant.last_login_at ? formatDate(tenant.last_login_at.slice(0, 10)) : 'nunca'}
        </span>
        <a href={`${base}/${tenant.slug}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-primary hover:underline">
          {base}/{tenant.slug} <ExternalLink className="size-3.5" aria-hidden />
        </a>
      </div>

      {/* Módulos */}
      <div>
        <h3 className="mb-2 text-sm font-bold">Módulos contratados</h3>
        <div className="flex flex-wrap gap-2">
          {modules.map((m) => {
            const on = tenant.modules.includes(m.code)
            return (
              <button
                key={m.code}
                type="button"
                aria-pressed={on}
                disabled={m.code === 'core' || toggleMod.isPending}
                onClick={() => toggleMod.mutate({ code: m.code, enabled: !on })}
                className={cn(
                  'h-9 rounded-full border px-3.5 text-xs font-bold transition-colors disabled:cursor-not-allowed',
                  on ? 'border-transparent bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-secondary',
                )}
              >
                {m.name}
              </button>
            )
          })}
        </div>
        <ErrorText>{toggleMod.isError ? (toggleMod.error as Error).message : null}</ErrorText>
      </div>

      {/* Licencia y cobro */}
      <div className="rounded-md border bg-secondary/30 p-3.5">
        <h3 className="mb-3 text-sm font-bold">Licencia y cobro mensual</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field id={`lic-st-${tenant.id}`} label="Estado">
            <Select id={`lic-st-${tenant.id}`} value={licStatus} onChange={(e) => setLicStatus(e.target.value as ControlTenant['license']['status'])}>
              <option value="active">Activa (operando normal)</option>
              <option value="warning">Aviso de cobro (solo ve el dueño)</option>
              <option value="suspended">Suspendida (pausa ventas y web)</option>
            </Select>
          </Field>
          <Field id={`lic-due-${tenant.id}`} label="Fecha de vencimiento">
            <Input id={`lic-due-${tenant.id}`} type="date" value={licDue} onChange={(e) => setLicDue(e.target.value)} />
          </Field>
          <Field id={`lic-msg-${tenant.id}`} label="Mensaje para el dueño">
            <Input
              id={`lic-msg-${tenant.id}`}
              placeholder="Ej: Tu mensualidad vence el viernes"
              value={licMsg}
              maxLength={300}
              onChange={(e) => setLicMsg(e.target.value)}
            />
          </Field>
        </div>
        <ErrorText>{saveLicense.isError ? (saveLicense.error as Error).message : null}</ErrorText>
        <div className="mt-3 flex items-center gap-3">
          <Button size="sm" onClick={() => saveLicense.mutate()} disabled={saveLicense.isPending}>
            {saveLicense.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Guardar licencia
          </Button>
          {saveLicense.isSuccess && <span className="text-xs text-muted-foreground">Licencia actualizada.</span>}
        </div>
      </div>

      {/* Personas */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold">Personas de la empresa</h3>
          <Button size="sm" variant="outline" onClick={() => setAddingOwner(true)}>
            <UserPlus aria-hidden /> Asignar dueño
          </Button>
        </div>
        <ul className="divide-y divide-border-subtle rounded-md border">
          {members.isPending && <li className="p-3"><Skeleton className="h-8" /></li>}
          {members.data?.members.map((m) => (
            <li key={m.user_id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{m.full_name || 'Sin nombre'}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {m.email} · {m.last_sign_in_at ? `entró el ${formatDate(m.last_sign_in_at.slice(0, 10))}` : 'nunca ha entrado'}
                </p>
              </div>
              {!m.is_active && <Badge variant="outline">Inactivo</Badge>}
              <Badge variant={m.role === 'owner' ? 'info' : 'secondary'}>{ROLE_LABELS[m.role as Role] ?? m.role}</Badge>
              <Button
                size="sm"
                variant="ghost"
                disabled={removeMember.isPending}
                onClick={() => {
                  if (window.confirm(`¿Quitar el acceso de ${m.full_name || m.email} a ${tenant.name}?`)) {
                    removeMember.mutate(m.user_id)
                  }
                }}
              >
                <UserMinus aria-hidden /> Quitar
              </Button>
            </li>
          ))}
        </ul>
      </div>

      {/* Zona de peligro */}
      <div className="space-y-2 rounded-md border border-destructive/30 p-3">
        <h3 className="text-sm font-bold text-destructive">Zona de peligro</h3>
        <p className="text-xs text-muted-foreground">Reiniciar deja la empresa limpia con turnos y plantillas por defecto. Eliminar borra todo.</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="destructive" onClick={() => setPurgeMode('reset')}>
            <RotateCcw aria-hidden /> Reiniciar datos
          </Button>
          <Button size="sm" variant="destructive" onClick={() => setPurgeMode('delete')}>
            <Trash2 aria-hidden /> Eliminar empresa
          </Button>
        </div>
      </div>

      {addingOwner && (
        <AddOwnerModal
          creds={creds}
          tenant={tenant}
          onClose={() => setAddingOwner(false)}
          onDone={() => {
            members.refetch()
            onChanged()
          }}
        />
      )}
      {purgeMode && (
        <PurgeModal
          creds={creds}
          tenant={tenant}
          mode={purgeMode}
          onClose={() => setPurgeMode(null)}
          onDone={purgeMode === 'delete' ? onDeleted : onChanged}
        />
      )}
    </div>
  )
}

function AddOwnerModal({
  creds,
  tenant,
  onClose,
  onDone,
}: {
  creds: ControlCredentials
  tenant: ControlTenant
  onClose: () => void
  onDone: () => void
}) {
  const [f, setF] = useState({ name: '', email: '', password: '' })
  const [error, setError] = useState<string | null>(null)
  const save = useMutation({
    mutationFn: () =>
      callControl(creds, {
        action: 'add_owner',
        tenant_id: tenant.id,
        full_name: f.name.trim(),
        email: f.email.trim(),
        password: f.password,
      }),
    onSuccess: () => {
      onDone()
      onClose()
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (f.name.trim().length < 2) return setError('Escribe el nombre.')
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) return setError('Correo no válido.')
    if (f.password.length < 8) return setError('Mínimo 8 caracteres.')
    setError(null)
    save.mutate()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Asignar dueño a {tenant.name}</DialogTitle>
          <DialogDescription>Se crea su cuenta con contraseña temporal.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} noValidate className="space-y-3">
          <Field id="ao-n" label="Nombre"><Input id="ao-n" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></Field>
          <Field id="ao-e" label="Correo"><Input id="ao-e" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field id="ao-p" label="Contraseña temporal"><Input id="ao-p" type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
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

function PurgeModal({
  creds,
  tenant,
  mode,
  onClose,
  onDone,
}: {
  creds: ControlCredentials
  tenant: ControlTenant
  mode: 'reset' | 'delete'
  onClose: () => void
  onDone: () => void
}) {
  const [typed, setTyped] = useState('')
  const run = useMutation({
    mutationFn: () =>
      callControl(creds, {
        action: mode === 'reset' ? 'reset_tenant' : 'delete_tenant',
        tenant_id: tenant.id,
        confirm_slug: typed.trim().toLowerCase(),
      }),
    onSuccess: () => {
      onDone()
      onClose()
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
              ? 'Borra ventas, pedidos, clientes, cajas, productos y tanques, y restaura caja principal, turnos y plantillas por defecto.'
              : 'Elimina la empresa por completo con todos sus registros.'}
          </DialogDescription>
        </DialogHeader>
        <Field id="p-slug" label={`Escribe ${tenant.slug} para confirmar`}>
          <Input id="p-slug" className="font-mono" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
        </Field>
        <ErrorText>{run.isError ? (run.error as Error).message : null}</ErrorText>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button variant="destructive" disabled={!ok || run.isPending} onClick={() => run.mutate()}>
            {mode === 'reset' ? 'Reiniciar datos' : 'Eliminar empresa'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
