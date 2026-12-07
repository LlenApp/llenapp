import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ErrorText, Field, Select } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { toSpanishError } from '@/lib/errors'
import { formatUsd, formatVes, parseAmount, PAYMENT_LABELS } from '@/lib/format'
import { supabase } from '@/lib/supabase'

export function CashAdjustmentDialog({ shiftId, onClose }: { shiftId: string; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [id] = useState(() => crypto.randomUUID())
  const [source, setSource] = useState('')
  const [destination, setDestination] = useState('')
  const [outgoing, setOutgoing] = useState('')
  const [incoming, setIncoming] = useState('')
  const [reason, setReason] = useState('')
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('record_cash_adjustment', {
        p_id: id, p_shift_id: shiftId,
        p_source_method: source || null, p_source_amount: source ? parseAmount(outgoing) : null,
        p_destination_method: destination || null, p_destination_amount: destination ? parseAmount(incoming) : null,
        p_reason: reason.trim(),
      })
      if (error) throw error
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cash-adjustments', shiftId] })
      onClose()
    },
  })
  const valid = source !== destination && reason.trim().length >= 3
    && (!source || parseAmount(outgoing) > 0) && (!destination || parseAmount(incoming) > 0)

  function submit(e: FormEvent) {
    e.preventDefault()
    if (valid && !save.isPending) save.mutate()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !save.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ajuste de caja</DialogTitle>
          <DialogDescription>Registra una entrada, una salida o un traspaso entre formas de pago del turno abierto.</DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={submit}>
          <div className="grid grid-cols-2 gap-3">
            <Field id="adjust-source" label="Sale de">
              <Select id="adjust-source" value={source} disabled={save.isPending} onChange={(e) => setSource(e.target.value)}>
                <option value="">Sin salida</option>
                {Object.entries(PAYMENT_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </Select>
            </Field>
            <Field id="adjust-outgoing" label="Monto de salida">
              <Input id="adjust-outgoing" inputMode="decimal" disabled={!source || save.isPending}
                value={outgoing} onChange={(e) => setOutgoing(e.target.value)} />
            </Field>
            <Field id="adjust-destination" label="Entra en">
              <Select id="adjust-destination" value={destination} disabled={save.isPending} onChange={(e) => setDestination(e.target.value)}>
                <option value="">Sin entrada</option>
                {Object.entries(PAYMENT_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </Select>
            </Field>
            <Field id="adjust-incoming" label="Monto de entrada">
              <Input id="adjust-incoming" inputMode="decimal" disabled={!destination || save.isPending}
                value={incoming} onChange={(e) => setIncoming(e.target.value)} />
            </Field>
          </div>
          <Field id="adjust-reason" label="Motivo">
            <Input id="adjust-reason" maxLength={300} value={reason} disabled={save.isPending} onChange={(e) => setReason(e.target.value)} />
          </Field>
          {save.isError && <ErrorText>{toSpanishError(save.error)}</ErrorText>}
          <Button type="submit" disabled={!valid || save.isPending}>Registrar ajuste</Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function describeLeg(method: string, amount: number) {
  const label = PAYMENT_LABELS[method as keyof typeof PAYMENT_LABELS] ?? method
  const value = method === 'cash_usd' || method === 'usdt' ? formatUsd(amount) : formatVes(amount)
  return `${label} ${value}`
}

export function CashAdjustments({ shiftId }: { shiftId: string }) {
  const items = useQuery({
    queryKey: ['cash-adjustments', shiftId],
    queryFn: async () => {
      const { data, error } = await supabase.from('cash_adjustments')
        .select('id, source_method, source_amount, destination_method, destination_amount, reason')
        .eq('shift_id', shiftId).order('created_at')
      if (error) throw error
      return data
    },
  })
  return (
    <section className="space-y-2 text-sm">
      <h3 className="font-semibold">Ajustes financieros</h3>
      {items.isError && <ErrorText>{toSpanishError(items.error)}</ErrorText>}
      {items.data?.length === 0 && <p className="text-muted-foreground">Sin ajustes.</p>}
      <ul className="space-y-1">
        {items.data?.map((item) => (
          <li key={item.id}>
            <span className="font-medium">{item.reason}</span>{' '}
            {item.source_method && <span>− {describeLeg(item.source_method, Number(item.source_amount))} </span>}
            {item.destination_method && <span>+ {describeLeg(item.destination_method, Number(item.destination_amount))}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}
