import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Copy, Loader2, Plus, Printer, RotateCcw, Trash2 } from 'lucide-react'
import QRCode from 'qrcode'
import { useAuth } from '@/auth/context'
import { ErrorText, Field } from '@/components/Field'
import { QrPosterDialog } from '@/components/QrPosterDialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { portalUrl, TEMPLATE_LABELS, TEMPLATE_VARIABLES, useTemplates, type TemplateKey } from '@/lib/orders'
import { useTenantSettings } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { useZonesSlots } from './StaffOrderDialog'

/** Web portal link, limits, zones, slots and WhatsApp templates (owner/admin). */
export function DeliverySettings() {
  const { membership, hasModule } = useAuth()
  const tenantId = membership!.tenant_id
  const canEdit = membership!.role === 'owner' || membership!.role === 'admin'
  const web = hasModule('web_orders')

  return (
    <div className="mt-6 space-y-6">
      {web && <PortalCard slug={membership!.tenant_slug} companyName={membership!.tenant_name} tenantId={tenantId} canEdit={membership!.role === 'owner'} />}
      {web && <PaymentDataCard tenantId={tenantId} canEdit={membership!.role === 'owner'} />}
      <ListEditor title="Zonas de entrega" table="delivery_zones" tenantId={tenantId} canEdit={canEdit} placeholder="Nueva zona, por ejemplo San Diego" />
      <ListEditor title="Turnos de entrega" table="delivery_slots" tenantId={tenantId} canEdit={canEdit} placeholder="Nuevo turno, por ejemplo Noche" />
      <TemplatesEditor tenantId={tenantId} canEdit={canEdit} />
    </div>
  )
}

function PortalCard({ slug, companyName, tenantId, canEdit }: { slug: string; companyName: string; tenantId: string; canEdit: boolean }) {
  const queryClient = useQueryClient()
  const url = portalUrl(slug)
  const [qr, setQr] = useState('')
  const [copied, setCopied] = useState(false)
  const [posterOpen, setPosterOpen] = useState(false)
  useEffect(() => {
    QRCode.toString(url, { type: 'svg', margin: 0 }).then(setQr)
  }, [url])

  const settings = useTenantSettings(tenantId)
  const [edits, setEdits] = useState<{ max?: string; days?: string }>({})
  const max = edits.max ?? String(settings.data?.web?.max_orders_per_hour ?? 3)
  const days = edits.days ?? String(settings.data?.customers?.reminder_days ?? 7)

  const save = useMutation({
    mutationFn: async () => {
      const m = Number(max)
      const d = Number(days)
      if (!(m >= 1 && m <= 20)) throw new Error('El límite de pedidos va de 1 a 20 por hora.')
      if (!(d >= 1 && d <= 90)) throw new Error('Los días para recordar van de 1 a 90.')
      const next = { ...settings.data, web: { ...(settings.data?.web ?? {}), max_orders_per_hour: m }, customers: { ...(settings.data?.customers ?? {}), reminder_days: d } }
      const { error } = await supabase.from('tenants').update({ settings: next }).eq('id', tenantId)
      if (error) throw error
    },
    onSuccess: () => {
      setEdits({})
      queryClient.invalidateQueries({ queryKey: ['tenant-settings', tenantId] })
    },
  })

  return (
    <section className="max-w-xl rounded-2xl border border-border/80 bg-card p-5 md:p-6">
      <h2 className="text-base font-bold">Pedidos por la web</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Comparte este enlace o el QR. Los clientes piden con su celular, sin crear cuenta. En Productos marca cuáles se venden por la web.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <div className="size-28 shrink-0 rounded-md bg-white p-2 [&_svg]:size-full" aria-label="QR del portal de pedidos" dangerouslySetInnerHTML={{ __html: qr }} />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="truncate font-mono text-xs sm:text-sm">{url}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(url).then(() => setCopied(true))}>
              <Copy aria-hidden /> {copied ? 'Copiado' : 'Copiar'}
            </Button>
            <Button size="sm" variant="outline" asChild>
              <a href={url} target="_blank" rel="noreferrer">Abrir</a>
            </Button>
            <Button size="sm" variant="default" onClick={() => setPosterOpen(true)} disabled={!qr}>
              <Printer aria-hidden /> Afiche y etiquetas QR
            </Button>
          </div>
        </div>
      </div>
      <fieldset disabled={!canEdit || save.isPending} className="mt-4 grid grid-cols-2 gap-3">
        <Field id="max-orders" label="Pedidos por celular por hora" hint="Evita pedidos falsos o repetidos">
          <Input id="max-orders" inputMode="numeric" className="tabular-nums" value={max} onChange={(e) => setEdits((s) => ({ ...s, max: e.target.value.replace(/\D/g, '') }))} />
        </Field>
        <Field id="rem-days" label="Recordar recompra cada (días)">
          <Input id="rem-days" inputMode="numeric" className="tabular-nums" value={days} onChange={(e) => setEdits((s) => ({ ...s, days: e.target.value.replace(/\D/g, '') }))} />
        </Field>
      </fieldset>
      <ErrorText>{save.isError ? (save.error instanceof Error && !('code' in save.error) ? save.error.message : toSpanishError(save.error)) : null}</ErrorText>
      {canEdit && (
        <div className="mt-3 flex items-center gap-3">
          <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending}>Guardar</Button>
          {save.isSuccess && <span role="status" className="text-sm text-muted-foreground">Guardado.</span>}
        </div>
      )}
      {posterOpen && qr && (
        <QrPosterDialog companyName={companyName} url={url} qrSvg={qr} onClose={() => setPosterOpen(false)} />
      )}
    </section>
  )
}

/** Bank data the portal shows so customers can pay before delivery. */
function PaymentDataCard({ tenantId, canEdit }: { tenantId: string; canEdit: boolean }) {
  const queryClient = useQueryClient()
  const settings = useTenantSettings(tenantId)
  const current = (settings.data?.payments ?? {}) as Record<string, string>
  const [f, setF] = useState<Record<string, string> | null>(null)
  const values = f ?? {
    mobile_bank: current.mobile_bank ?? '',
    mobile_phone: current.mobile_phone ?? '',
    mobile_id: current.mobile_id ?? '',
    binance: current.binance ?? '',
  }
  const set = (k: string, v: string) => setF({ ...values, [k]: v.slice(0, 80) })

  const save = useMutation({
    mutationFn: async () => {
      const payments = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v))
      const { error } = await supabase.from('tenants').update({ settings: { ...settings.data, payments } }).eq('id', tenantId)
      if (error) throw error
    },
    onSuccess: () => {
      setF(null)
      queryClient.invalidateQueries({ queryKey: ['tenant-settings', tenantId] })
    },
  })

  return (
    <section className="max-w-xl rounded-2xl border border-border/80 bg-card p-5 md:p-6">
      <h2 className="text-base font-bold">Datos para que el cliente pague</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Se muestran en el portal y en el seguimiento del pedido, junto al botón "Ya pagué" para subir el comprobante.
      </p>
      <fieldset disabled={!canEdit || save.isPending} className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field id="pm-bank" label="Banco (pago móvil)"><Input id="pm-bank" placeholder="Banesco" value={values.mobile_bank} onChange={(e) => set('mobile_bank', e.target.value)} /></Field>
        <Field id="pm-phone" label="Teléfono del pago móvil"><Input id="pm-phone" inputMode="tel" className="tabular-nums" placeholder="0412 123 4567" value={values.mobile_phone} onChange={(e) => set('mobile_phone', e.target.value)} /></Field>
        <Field id="pm-id" label="Cédula o RIF"><Input id="pm-id" className="font-mono" placeholder="V-12345678" value={values.mobile_id} onChange={(e) => set('mobile_id', e.target.value)} /></Field>
        <Field id="pm-binance" label="Binance Pay (correo o ID, opcional)"><Input id="pm-binance" value={values.binance} onChange={(e) => set('binance', e.target.value)} /></Field>
      </fieldset>
      <ErrorText>{save.isError ? toSpanishError(save.error) : null}</ErrorText>
      {canEdit && (
        <div className="mt-3 flex items-center gap-3">
          <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending || !f}>Guardar</Button>
          {save.isSuccess && !f && <span role="status" className="text-sm text-muted-foreground">Guardado.</span>}
        </div>
      )}
    </section>
  )
}

function ListEditor({
  title,
  table,
  tenantId,
  canEdit,
  placeholder,
}: {
  title: string
  table: 'delivery_zones' | 'delivery_slots'
  tenantId: string
  canEdit: boolean
  placeholder: string
}) {
  const queryClient = useQueryClient()
  const zs = useZonesSlots(tenantId)
  const rows = table === 'delivery_zones' ? zs.data?.zones : zs.data?.slots
  const [name, setName] = useState('')
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['zones-slots', tenantId] })
    queryClient.invalidateQueries({ queryKey: ['setup-zones-slots', tenantId] })
  }

  const add = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from(table).insert({ tenant_id: tenantId, name: name.trim(), sort_order: (rows?.length ?? 0) + 1 })
      if (error) throw error
    },
    onSuccess: () => {
      setName('')
      refresh()
    },
  })
  const update = useMutation({
    mutationFn: async (v: { id: string; name?: string; is_active?: boolean }) => {
      const { id, ...patch } = v
      const { error } = await supabase.from(table).update(patch).eq('id', id)
      if (error) throw error
    },
    onSuccess: refresh,
  })
  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from(table).delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: refresh,
  })

  return (
    <section className="max-w-xl rounded-lg border bg-card">
      <h2 className="border-b px-4 py-3 text-base font-bold">{title}</h2>
      <ul className="divide-y">
        {rows?.map((r) => (
          <li key={r.id} className="flex items-center gap-2 px-4 py-2">
            <Input
              aria-label={`Nombre de ${r.name}`}
              defaultValue={r.name}
              disabled={!canEdit}
              className="h-8 flex-1"
              onBlur={(e) => {
                const v = e.target.value.trim()
                if (v.length >= 2 && v !== r.name) update.mutate({ id: r.id, name: v })
              }}
            />
            <label className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" className="size-4 accent-primary" checked={r.is_active} disabled={!canEdit}
                onChange={(e) => update.mutate({ id: r.id, is_active: e.target.checked })} />
              Activo
            </label>
            {canEdit && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Eliminar ${r.name}`}
                disabled={remove.isPending}
                onClick={() => {
                  if (window.confirm(`¿Eliminar "${r.name}"?`)) remove.mutate(r.id)
                }}
              >
                <Trash2 />
              </Button>
            )}
          </li>
        ))}
        {rows?.length === 0 && (
          <li className="px-4 py-3 text-sm text-muted-foreground">Aún no hay opciones creadas.</li>
        )}
      </ul>
      {canEdit && (
        <form
          className="flex gap-2 border-t px-4 py-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim().length >= 2) add.mutate()
          }}
        >
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={placeholder} maxLength={60} />
          <Button type="submit" variant="outline" disabled={name.trim().length < 2 || add.isPending}>
            <Plus aria-hidden /> Agregar
          </Button>
        </form>
      )}
      <div className="px-4 pb-2">
        <ErrorText>
          {add.isError ? toSpanishError(add.error) : update.isError ? toSpanishError(update.error) : remove.isError ? toSpanishError(remove.error) : null}
        </ErrorText>
      </div>
    </section>
  )
}

function TemplatesEditor({ tenantId, canEdit }: { tenantId: string; canEdit: boolean }) {
  const queryClient = useQueryClient()
  const templates = useTemplates(tenantId)
  const [draft, setDraft] = useState<Partial<Record<TemplateKey, string>> | null>(null)
  const values = draft ?? templates.data ?? {}

  const saveAll = useMutation({
    mutationFn: async () => {
      const rows = (Object.keys(TEMPLATE_LABELS) as TemplateKey[])
        .map((key) => ({ tenant_id: tenantId, key, body: (values[key] ?? '').trim() }))
        .filter((r) => r.body.length >= 5)
      if (rows.length === 0) throw new Error('Escribe al menos un mensaje de 5 o más letras, o pulsa "Restaurar sugeridos".')
      const existing = templates.data ?? {}
      for (const r of rows) {
        if (existing[r.key] !== undefined) {
          const { error } = await supabase
            .from('message_templates')
            .update({ body: r.body })
            .eq('tenant_id', tenantId)
            .eq('key', r.key)
          if (error) throw error
        } else {
          const { error } = await supabase.from('message_templates').insert(r)
          if (error) throw error
        }
      }
    },
    onSuccess: () => {
      setDraft(null)
      queryClient.invalidateQueries({ queryKey: ['templates', tenantId] })
    },
  })

  const restore = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('restore_default_templates', { p_tenant_id: tenantId })
      if (error) throw error
    },
    onSuccess: () => {
      setDraft(null)
      queryClient.invalidateQueries({ queryKey: ['templates', tenantId] })
    },
  })

  return (
    <section className="max-w-xl rounded-2xl border border-border/80 bg-card p-5 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold">Mensajes de WhatsApp</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Se abren en tu WhatsApp ya escritos; tú decides enviarlos. Variables: <span className="tabular-nums">{TEMPLATE_VARIABLES.join(' ')}</span>
          </p>
        </div>
        {canEdit && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={restore.isPending || saveAll.isPending}
            onClick={() => {
              if (window.confirm('¿Restaurar los 4 mensajes sugeridos por defecto?')) restore.mutate()
            }}
          >
            <RotateCcw aria-hidden /> Restaurar sugeridos
          </Button>
        )}
      </div>
      <div className="mt-4 space-y-4">
        {(Object.keys(TEMPLATE_LABELS) as TemplateKey[]).map((key) => (
          <Field key={key} id={`tpl-${key}`} label={TEMPLATE_LABELS[key]}>
            <textarea
              id={`tpl-${key}`}
              value={values[key] ?? ''}
              disabled={!canEdit}
              rows={3}
              maxLength={600}
              onChange={(e) => setDraft({ ...(draft ?? templates.data ?? {}), [key]: e.target.value })}
              className="w-full rounded-md border border-input bg-card px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
          </Field>
        ))}
      </div>
      <ErrorText>
        {saveAll.isError
          ? saveAll.error instanceof Error && !('code' in saveAll.error)
            ? saveAll.error.message
            : toSpanishError(saveAll.error)
          : restore.isError
            ? toSpanishError(restore.error)
            : null}
      </ErrorText>
      {canEdit && (
        <div className="mt-4 flex items-center gap-3">
          <Button size="sm" onClick={() => saveAll.mutate()} disabled={!draft || saveAll.isPending || restore.isPending}>
            {saveAll.isPending && <Loader2 className="animate-spin" aria-hidden />}
            Guardar mensajes
          </Button>
          {(saveAll.isSuccess || restore.isSuccess) && !draft && (
            <span role="status" className="text-sm text-muted-foreground">Mensajes guardados.</span>
          )}
        </div>
      )}
    </section>
  )
}
