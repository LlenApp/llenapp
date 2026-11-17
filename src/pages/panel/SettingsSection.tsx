import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Minus } from 'lucide-react'
import { useAuth } from '@/auth/context'
import { ErrorText, Field, Select } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { parseAmount } from '@/lib/format'
import { readSettings } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'

/** Inventory rules (owner only) and the list of modules the company has. */
export function SettingsSection() {
  const { membership, hasModule } = useAuth()
  const tenantId = membership!.tenant_id
  const isOwner = membership!.role === 'owner'
  const queryClient = useQueryClient()

  const tenant = useQuery({
    queryKey: ['tenant-settings', tenantId],
    queryFn: async () => {
      const { data, error } = await supabase.from('tenants').select('settings').eq('id', tenantId).single()
      if (error) throw error
      return { raw: data.settings as Record<string, unknown>, parsed: readSettings(data.settings) }
    },
  })

  const modules = useQuery({
    queryKey: ['modules'],
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.from('modules').select('code, name, tier').order('sort_order')
      if (error) throw error
      return data
    },
  })

  return (
    <div className="mt-6 space-y-6">
      {tenant.data && (
        <InventoryForm
          key={JSON.stringify(tenant.data.parsed)}
          disabled={!isOwner}
          initial={tenant.data.parsed}
          onSave={async (next) => {
            const settings = { ...tenant.data.raw, ...next }
            const { error } = await supabase.from('tenants').update({ settings }).eq('id', tenantId)
            if (error) throw error
            queryClient.invalidateQueries({ queryKey: ['tenant-settings', tenantId] })
          }}
        />
      )}

      <section className="max-w-xl rounded-lg border bg-card">
        <h2 className="border-b px-4 py-3 text-sm font-semibold">Módulos contratados</h2>
        <ul className="divide-y">
          {modules.data?.map((m) => {
            const on = hasModule(m.code)
            return (
              <li key={m.code} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                {on ? <Check className="size-4 text-primary" aria-label="Activo" /> : <Minus className="size-4 text-muted-foreground" aria-label="Inactivo" />}
                <span className={on ? '' : 'text-muted-foreground'}>{m.name}</span>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}

function InventoryForm({
  initial,
  disabled,
  onSave,
}: {
  initial: ReturnType<typeof readSettings>
  disabled: boolean
  onSave: (s: ReturnType<typeof readSettings>) => Promise<void>
}) {
  const [policy, setPolicy] = useState(initial.inventory.on_insufficient)
  const [loss, setLoss] = useState(String(initial.water.refill_loss_pct).replace('.', ','))
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const save = useMutation({ mutationFn: onSave, onSuccess: () => setSaved(true) })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    setSaved(false)
    const n = parseAmount(loss || '0')
    if (!Number.isFinite(n) || n < 0 || n > 20) return setError('La merma va de 0 a 20 %.')
    setError(null)
    save.mutate({ inventory: { on_insufficient: policy }, water: { refill_loss_pct: n } })
  }

  return (
    <form onSubmit={onSubmit} noValidate className="max-w-xl space-y-4 rounded-lg border bg-card p-4 md:p-6">
      <h2 className="text-sm font-semibold">Reglas de inventario</h2>
      <fieldset disabled={disabled || save.isPending} className="space-y-4">
        <Field id="policy" label="Si no alcanza el agua o la existencia">
          <Select id="policy" value={policy} onChange={(e) => setPolicy(e.target.value as 'warn' | 'block')}>
            <option value="warn">Avisar y dejar vender</option>
            <option value="block">No dejar vender</option>
          </Select>
        </Field>
        <Field id="loss" label="Merma por recarga (%)" hint="Agua que se pierde al llenar cada botellón. Normalmente 0.">
          <Input id="loss" inputMode="decimal" className="font-mono" value={loss} onChange={(e) => setLoss(e.target.value)} />
        </Field>
      </fieldset>
      <ErrorText>{error ?? (save.isError ? toSpanishError(save.error) : null)}</ErrorText>
      {!disabled && (
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={save.isPending}>
            Guardar reglas
          </Button>
          {saved && <span role="status" className="text-sm text-muted-foreground">Guardado.</span>}
        </div>
      )}
    </form>
  )
}
