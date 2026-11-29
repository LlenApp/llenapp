import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, RefreshCw } from 'lucide-react'
import { useAuth } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { ErrorText, Field } from '@/components/Field'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDate, formatRate, isRateStale, parseAmount, todayInCaracas } from '@/lib/format'
import { useCurrentRate } from '@/lib/queries'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'

export function RatePage() {
  const { membership } = useAuth()
  const tenantId = membership!.tenant_id
  const queryClient = useQueryClient()
  const current = useCurrentRate(tenantId)
  const [value, setValue] = useState('')
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [syncNotice, setSyncNotice] = useState<string | null>(null)

  const history = useQuery({
    queryKey: ['rate-history', tenantId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('exchange_rates')
        .select('id, rate_date, rate_ves, source, created_at')
        .eq('tenant_id', tenantId)
        .order('rate_date', { ascending: false })
        .order('source')
        .limit(30)
      if (error) throw error
      return data
    },
  })

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['rate', tenantId] })
    queryClient.invalidateQueries({ queryKey: ['rate-history', tenantId] })
  }

  const syncBcv = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke('sync-bcv')
      if (error) throw new Error('No se pudo conectar con el sincronizador del BCV.')
      if (data?.error) throw new Error(String(data.error))
      return data as { synced: number; latest: { rateDate: string; rate: number } }
    },
    onSuccess: (res) => {
      setSyncNotice(`BCV sincronizado: ${formatRate(res.latest.rate)} (${formatDate(res.latest.rateDate)})`)
      refresh()
    },
  })

  const setManual = useMutation({
    mutationFn: async (rate: number) => {
      const { error } = await supabase.rpc('set_manual_rate', { p_tenant_id: tenantId, p_rate_ves: rate })
      if (error) throw error
    },
    onSuccess: () => {
      setValue('')
      refresh()
    },
  })

  const clearManual = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('clear_manual_rate', { p_tenant_id: tenantId })
      if (error) throw error
    },
    onSuccess: refresh,
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    const n = parseAmount(value)
    if (!Number.isFinite(n) || n <= 0 || n >= 1e9) {
      setFieldError('Escribe la tasa en Bs por dólar, por ejemplo 236,45')
      return
    }
    setFieldError(null)
    setManual.mutate(n)
  }

  const today = todayInCaracas()
  const stale = current.data && isRateStale(current.data.rate_date, today)
  const upcoming = history.data?.find((r) => r.rate_date > today && r.source === 'bcv')

  return (
    <>
      <PageHeader title="Tasa del día" description="Bolívares por dólar. Cada venta guarda la tasa que tenía en ese momento." />

      <section className="mb-6 rounded-2xl border border-border/80 bg-card p-5 md:p-6">
        {current.isPending ? (
          <Skeleton className="h-16 w-48" />
        ) : current.data ? (
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-3xl font-bold font-display tabular-nums">{formatRate(current.data.rate_ves)}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {current.data.source === 'manual' ? 'Fijada a mano' : 'BCV'} · vigente desde {formatDate(current.data.rate_date)}
              </p>
              {stale && (
                <p className="mt-1 text-sm text-warning">
                  No hay tasa nueva para hoy. Se está usando la última disponible.
                </p>
              )}
              {upcoming && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Próxima tasa BCV ya cargada: <span className="font-semibold tabular-nums">{formatRate(Number(upcoming.rate_ves))}</span> para el {formatDate(upcoming.rate_date)}.
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => { setSyncNotice(null); syncBcv.mutate() }} disabled={syncBcv.isPending}>
                <RefreshCw className={syncBcv.isPending ? 'animate-spin' : ''} aria-hidden />
                Sincronizar BCV
              </Button>
              {current.data.source === 'manual' && current.data.rate_date === today && (
                <Button variant="outline" size="sm" onClick={() => clearManual.mutate()} disabled={clearManual.isPending}>
                  Volver a la tasa BCV
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-warning">Todavía no hay tasa cargada. Sincronízala con el BCV o fíjala abajo para poder vender.</p>
            <Button variant="outline" size="sm" onClick={() => syncBcv.mutate()} disabled={syncBcv.isPending}>
              <RefreshCw className={syncBcv.isPending ? 'animate-spin' : ''} aria-hidden />
              Sincronizar BCV
            </Button>
          </div>
        )}
        {syncNotice && <p role="status" className="mt-2 text-xs text-muted-foreground">{syncNotice}</p>}
        <ErrorText>{clearManual.isError ? toSpanishError(clearManual.error) : syncBcv.isError ? (syncBcv.error as Error).message : null}</ErrorText>
      </section>

      <form onSubmit={onSubmit} noValidate className="mb-6 max-w-md space-y-3 rounded-lg border bg-card p-4 md:p-6">
        <h2 className="text-base font-bold">Fijar la tasa de hoy a mano</h2>
        <Field id="rate" label="Bs por dólar" error={fieldError ?? undefined} hint="Se usa solo hoy. Mañana vuelve la tasa BCV.">
          <Input
            id="rate"
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="tabular-nums"
            aria-invalid={!!fieldError}
          />
        </Field>
        <ErrorText>{setManual.isError ? toSpanishError(setManual.error) : null}</ErrorText>
        <Button type="submit" disabled={setManual.isPending}>
          {setManual.isPending && <Loader2 className="animate-spin" aria-hidden />}
          Fijar tasa
        </Button>
      </form>

      <section className="rounded-lg border bg-card">
        <h2 className="border-b px-4 py-3 text-base font-bold">Historial</h2>
        <ul className="divide-y">
          {history.data?.map((r) => (
            <li key={r.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
              <span className="tabular-nums">{formatDate(r.rate_date)}</span>
              <span className="flex items-center gap-3">
                <Badge variant={r.source === 'manual' ? 'warning' : 'outline'}>{r.source === 'manual' ? 'Manual' : 'BCV'}</Badge>
                <span className="w-28 text-right">{formatRate(Number(r.rate_ves))}</span>
              </span>
            </li>
          ))}
          {history.data?.length === 0 && <li className="px-4 py-3 text-sm text-muted-foreground">Sin registros.</li>}
        </ul>
      </section>
    </>
  )
}
