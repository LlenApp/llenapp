import { useState } from 'react'
import { Button } from '@/components/ui/button'

const modules = {
  Clientes: {
    action: 'Agregar cliente',
    fields: ['Nombre ficticio', 'Cédula ficticia', 'Dirección de ejemplo'],
    initial: [['María Pérez', 'V-00000001', 'Valencia'], ['Luis Díaz', 'V-00000002', 'Naguanagua']],
  },
  Agua: {
    action: 'Registrar entrada',
    fields: ['Tanque', 'Litros'],
    initial: [['Tanque principal', '4250'], ['Tanque auxiliar', '900']],
  },
  Calidad: {
    action: 'Registrar control',
    fields: ['Muestra', 'pH', 'TDS (ppm)'],
    initial: [['Control de hoy', '7,1', '42']],
  },
  Personal: {
    action: 'Agregar integrante',
    fields: ['Nombre ficticio', 'Cargo'],
    initial: [['Ana', 'Dueña'], ['Luis', 'Repartidor']],
  },
  Empresa: {
    action: 'Actualizar información de prueba',
    fields: ['Nombre comercial', 'Ciudad', 'Horario'],
    initial: [['Agua Cristalina', 'Valencia', '8:00 a. m. a 5:00 p. m.']],
  },
}

type Module = keyof typeof modules
const card = 'rounded-2xl border border-border bg-card p-4 sm:p-6'
const input = 'h-10 rounded-lg border border-border bg-background px-3'

export function DemoPlantModules({ view, activity, log }: { view: string; activity: string[]; log: (entry: string) => void }) {
  const [records, setRecords] = useState<Partial<Record<Module, string[][]>>>({})
  const [verified, setVerified] = useState(false)
  const [search, setSearch] = useState('')

  if (view === 'Auditoría') {
    return <section className={card} aria-label="Actividad de la sesión">
      <ul className="divide-y divide-border">{activity.map((entry, index) => <li className="py-3" key={index}>{entry}</li>)}</ul>
    </section>
  }

  if (view === 'Pago móvil') {
    return <section className={card + ' space-y-3'}>
      <h2 className="font-bold">Referencia de ejemplo 123456</h2>
      <p>US$5,00 · {verified ? 'Verificada' : 'Pendiente de revisión'}</p>
      <Button disabled={verified} onClick={() => {
        setVerified(true)
        log('Pago móvil verificado · referencia 123456')
      }}>Verificar pago</Button>
    </section>
  }

  if (!Object.hasOwn(modules, view)) return null

  const module = view as Module
  const { action, fields, initial } = modules[module]
  const current = records[module] ?? initial
  const visible = module === 'Clientes' ? current.filter((record) => record[1].includes(search.trim())) : current

  return <section className={card + ' space-y-4'}>
    {module === 'Clientes' && <label className="grid max-w-xs gap-1 text-sm">
      Buscar por cédula<input className={input} value={search} onChange={(event) => setSearch(event.target.value)} />
    </label>}
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead><tr>{fields.map((field) => <th className="px-2 py-3" key={field} scope="col">{field}</th>)}</tr></thead>
        <tbody className="divide-y divide-border">{visible.map((record, index) =>
          <tr key={index}>{record.map((value, column) => <td className="px-2 py-3" key={column}>{value}</td>)}</tr>,
        )}</tbody>
      </table>
    </div>
    {!visible.length && <p role="status">No se encontraron registros.</p>}
    <form key={module} className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      const row = fields.map((field) => String(form.get(field)).trim())
      if (row.some((value) => !value)) return
      setRecords((old) => ({ ...old, [module]: module === 'Empresa' ? [row] : [...(old[module] ?? initial), row] }))
      log(action + ' · ' + row[0])
      event.currentTarget.reset()
    }}>
      {fields.map((field) => <label key={field} className="grid gap-1 text-sm">{field}
        <input name={field} className={input} required defaultValue={module === 'Empresa' ? current[0][fields.indexOf(field)] : undefined} />
      </label>)}
      <Button type="submit">{action}</Button>
    </form>
  </section>
}
