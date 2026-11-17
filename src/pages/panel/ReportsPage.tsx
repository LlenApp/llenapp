import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { z } from 'zod'
import { useAuth } from '@/auth/context'
import { PageHeader } from '@/components/AppShell'
import { ErrorText } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDate, formatLiters, formatQty, formatUsd, formatVes, PAYMENT_LABELS, todayInCaracas } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { toSpanishError } from '@/lib/errors'
import { cn } from '@/lib/utils'

const num = z.coerce.number()
const reportSchema = z.object({
  totals: z.object({ sales: num, voided: num, usd: num, ves: num, liters: num }),
  by_day: z.array(z.object({ day: z.string(), sales: num, usd: num, ves: num })),
  by_product: z.array(z.object({ name: z.string(), qty: num, usd: num, liters: num })),
  by_seller: z.array(z.object({ name: z.string(), sales: num, usd: num })),
  by_method: z.array(z.object({ method: z.string(), currency: z.string(), amount: num, amount_usd: num, pending: num })),
})
type Report = z.infer<typeof reportSchema>

function shiftDays(iso: string, days: number) {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** CSV with ";" and decimal comma, so Excel in Spanish opens it correctly. */
function downloadCsv(name: string, header: string[], rows: (string | number)[][]) {
  const cell = (v: string | number) => {
    const s = typeof v === 'number' ? String(v).replace('.', ',') : v
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = '﻿' + [header, ...rows].map((r) => r.map(cell).join(';')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `${name}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export function ReportsPage() {
  const { membership } = useAuth()
  const tenantId = membership!.tenant_id
  const today = todayInCaracas()
  const [range, setRange] = useState({ from: today, to: today })

  const presets = [
    { label: 'Hoy', from: today, to: today },
    { label: '7 días', from: shiftDays(today, -6), to: today },
    { label: 'Este mes', from: `${today.slice(0, 8)}01`, to: today },
  ]

  const report = useQuery({
    queryKey: ['report', tenantId, range.from, range.to],
    queryFn: async (): Promise<Report> => {
      const { data, error } = await supabase.rpc('get_sales_report', {
        p_tenant_id: tenantId,
        p_from: range.from,
        p_to: range.to,
      })
      if (error) throw error
      return reportSchema.parse(data)
    },
  })

  const r = report.data
  const file = (part: string) => `${part}_${range.from}_${range.to}`

  return (
    <>
      <PageHeader title="Reportes" description="Ventas completadas en el período. Las anuladas no suman." />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {presets.map((p) => (
          <Button
            key={p.label}
            size="sm"
            variant={range.from === p.from && range.to === p.to ? 'default' : 'outline'}
            onClick={() => setRange({ from: p.from, to: p.to })}
          >
            {p.label}
          </Button>
        ))}
        <div className="flex items-center gap-1">
          <Input type="date" aria-label="Desde" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange((v) => ({ ...v, from: e.target.value }))} className="h-8 w-auto font-mono" />
          <span className="text-muted-foreground">–</span>
          <Input type="date" aria-label="Hasta" value={range.to} min={range.from} max={today} onChange={(e) => e.target.value && setRange((v) => ({ ...v, to: e.target.value }))} className="h-8 w-auto font-mono" />
        </div>
      </div>

      <ErrorText>{report.isError ? toSpanishError(report.error) : null}</ErrorText>

      <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4">
        {[
          { label: 'Ventas', value: r ? String(r.totals.sales) : null, sub: r && r.totals.voided ? `${r.totals.voided} anuladas` : undefined },
          { label: 'Total $', value: r ? formatUsd(r.totals.usd) : null },
          { label: 'Total Bs', value: r ? formatVes(r.totals.ves) : null },
          { label: 'Agua vendida', value: r ? formatLiters(r.totals.liters) : null },
        ].map((t) => (
          <div key={t.label} className="rounded-lg border bg-card px-3 py-3">
            <p className="text-xs text-muted-foreground">{t.label}</p>
            {t.value === null ? <Skeleton className="mt-1 h-6 w-20" /> : <p className="mt-0.5 truncate font-mono text-lg font-semibold">{t.value}</p>}
            {t.sub && <p className="text-xs text-muted-foreground">{t.sub}</p>}
          </div>
        ))}
      </div>

      {r && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Table
            title="Por forma de pago"
            head={['Forma', 'Monto', 'En $']}
            rows={r.by_method.map((m) => [
              `${PAYMENT_LABELS[m.method] ?? m.method}${m.pending ? ` (${m.pending} por verificar)` : ''}`,
              m.currency === 'USD' ? formatUsd(m.amount) : formatVes(m.amount),
              formatUsd(m.amount_usd),
            ])}
            onCsv={() => downloadCsv(file('formas_de_pago'), ['Forma', 'Moneda', 'Monto', 'Monto USD'], r.by_method.map((m) => [PAYMENT_LABELS[m.method] ?? m.method, m.currency, m.amount, m.amount_usd]))}
          />
          <Table
            title="Por producto"
            head={['Producto', 'Cant.', 'Total $']}
            rows={r.by_product.map((p) => [p.name, formatQty(p.qty), formatUsd(p.usd)])}
            onCsv={() => downloadCsv(file('productos'), ['Producto', 'Cantidad', 'Total USD', 'Litros'], r.by_product.map((p) => [p.name, p.qty, p.usd, p.liters]))}
          />
          <Table
            title="Por vendedor"
            head={['Vendedor', 'Ventas', 'Total $']}
            rows={r.by_seller.map((s) => [s.name, String(s.sales), formatUsd(s.usd)])}
            onCsv={() => downloadCsv(file('vendedores'), ['Vendedor', 'Ventas', 'Total USD'], r.by_seller.map((s) => [s.name, s.sales, s.usd]))}
          />
          <Table
            title="Por día"
            head={['Día', 'Ventas', 'Total $']}
            rows={r.by_day.map((d) => [formatDate(d.day), String(d.sales), formatUsd(d.usd)])}
            onCsv={() => downloadCsv(file('dias'), ['Dia', 'Ventas', 'Total USD', 'Total Bs'], r.by_day.map((d) => [d.day, d.sales, d.usd, d.ves]))}
          />
        </div>
      )}
    </>
  )
}

function Table({ title, head, rows, onCsv }: { title: string; head: string[]; rows: string[][]; onCsv: () => void }) {
  return (
    <section className="rounded-lg border bg-card">
      <div className="flex items-center justify-between border-b px-4 py-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        <Button variant="ghost" size="sm" onClick={onCsv} disabled={rows.length === 0} title="Descargar para Excel">
          <Download aria-hidden /> CSV
        </Button>
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">Sin datos en este período.</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-muted-foreground">
              {head.map((h, i) => (
                <th key={h} className={cn('px-4 py-1.5 font-normal', i === 0 ? 'text-left' : 'text-right')}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((row, i) => (
              <tr key={i}>
                {row.map((c, j) => (
                  <td key={j} className={cn('px-4 py-2', j === 0 ? 'text-left' : 'text-right font-mono')}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}
