import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { LlenappWordmark } from '@/components/Logo'
import { Button } from '@/components/ui/button'

const products = [
  { name: 'Recarga 19 L', prices: [200, 250, 175] },
  { name: 'Recarga 12 L', prices: [150, 190, 125] },
  { name: 'Agua 5 L', prices: [120, 150, 100] },
  { name: 'Bolsa de hielo', prices: [210, 250, 180] },
]
const rates = ['Planta', 'Delivery', 'Mayor']
const salesExample = [4200, 5800, 4900, 7600, 6400, 8500]
const screenPreviews: Partial<Record<View, string>> = {
  Inicio: 'panel', POS: 'pos-tablet', Pedidos: 'pedidos', Despacho: 'despacho', Caja: 'caja',
  Clientes: 'clientes', Agua: 'agua', Calidad: 'calidad', 'Pago móvil': 'pagos', Reportes: 'reportes',
}
const views = ['Inicio', 'Pedidos', 'Despacho', 'POS', 'Caja', 'Productos', 'Clientes', 'Agua', 'Calidad', 'Pago móvil', 'Reportes', 'Personal', 'Empresa', 'Auditoría'] as const
type View = typeof views[number]
type Cart = { product: number; rate: number; qty: number }[]
type Order = { id: number; detail: string; amount: number; status: 'Pendiente' | 'En reparto' | 'Entregado' }
const initialOrders: Order[] = [{ id: 1, detail: '2 × Recarga 19 L', amount: 500, status: 'Pendiente' }]
const examples: Partial<Record<View, string[]>> = {
  Clientes: ['María Pérez · V-00000001 · Valencia', 'Luis Díaz · V-00000002 · Naguanagua'],
  Agua: ['Tanque principal · 4.250 L de 5.000 L', 'Tanque auxiliar · 900 L de 2.000 L'],
  Calidad: ['Control de hoy · pH 7,1 · TDS 42 ppm', 'Próximo mantenimiento · Filtros de planta'],
  'Pago móvil': ['Referencia ficticia 123456 · US$5,00 · Verificada'],
  Personal: ['Ana · Dueña', 'Luis · Repartidor'],
  Empresa: ['Agua Cristalina · Valencia', 'Horario de ejemplo · 8:00 a. m. a 5:00 p. m.'],
  Auditoría: ['Apertura de caja · Ana', 'Control de calidad · Luis'],
}
const money = (cents: number) => new Intl.NumberFormat('es-VE', { style: 'currency', currency: 'USD' }).format(cents / 100)
const total = (cart: Cart) => cart.reduce((sum, row) => sum + row.qty * products[row.product].prices[row.rate], 0)
const box = 'rounded-2xl border border-border bg-card p-4 sm:p-6'
const input = 'h-10 rounded-lg border border-border bg-background px-3'

export function DemoPage() {
  const [params, setParams] = useSearchParams()
  const portal = params.get('vista') === 'portal'
  const [view, setView] = useState<View>('Inicio')
  const [orders, setOrders] = useState<Order[]>(initialOrders)
  const [portalCart, setPortalCart] = useState<Cart>([])
  const [posCart, setPosCart] = useState<Cart>([])
  const [tracking, setTracking] = useState<number>()
  const [sales, setSales] = useState(0)
  const [turnOpen, setTurnOpen] = useState(true)
  const [counted, setCounted] = useState('')
  const [result, setResult] = useState<number | null>(null)
  const [payment, setPayment] = useState('Al recibir')
  const setCart = portal ? setPortalCart : setPosCart
  const cart = portal ? portalCart : posCart
  const latest = orders.find((order) => order.id === tracking)
  const add = (product: number) => setCart((old) => old.some((row) => row.product === product)
    ? old.map((row) => row.product === product ? { ...row, qty: row.qty + 1 } : row)
    : [...old, { product, qty: 1, rate: portal ? 1 : 0 }])

  function submitOrder() {
    const id = orders.length + 1
    setOrders([...orders, { id, detail: portalCart.map((row) => row.qty + ' × ' + products[row.product].name).join(', '), amount: total(portalCart), status: 'Pendiente' }])
    setTracking(id)
    setPortalCart([])
  }

  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-8">
          <Link to="/?landing" aria-label="Volver a LlenApp"><LlenappWordmark /></Link>
          <div className="flex flex-wrap gap-2" aria-label="Vista de la demo">
            <Button variant={portal ? 'outline' : 'default'} onClick={() => setParams({})}>Panel de la planta</Button>
            <Button variant={portal ? 'default' : 'outline'} onClick={() => setParams({ vista: 'portal' })}>Portal del cliente</Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-screen-2xl space-y-5 px-4 py-5 sm:px-8">
        <p className="rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm">Demo de Agua Cristalina · Usa datos ficticios. Al recargar se reinicia todo. Los pagos y las entregas son simulados.</p>
        {!portal && (
          <nav aria-label="Módulos de la planta" className="flex flex-wrap gap-2">
            {views.map((item) => <Button key={item} size="sm" variant={view === item ? 'default' : 'outline'} onClick={() => setView(item)}>{item}</Button>)}
          </nav>
        )}
        <h1 className="font-display text-3xl font-extrabold">{portal ? 'Haz tu pedido' : view === 'Inicio' ? 'Panel de la planta' : view}</h1>
        {!portal && (view === 'Inicio' || view === 'Reportes') && (
          <section className="grid gap-3 sm:grid-cols-3">
            {[['Pedidos pendientes', orders.filter((order) => order.status === 'Pendiente').length], ['Entregados', orders.filter((order) => order.status === 'Entregado').length], ['Ventas de la sesión', money(sales)]].map(([label, value]) =>
              <div key={label} className={box}><p className="text-muted-foreground">{label}</p><p className="mt-2 text-3xl font-bold">{value}</p></div>)}
          </section>
        )}
        {!portal && (view === 'Inicio' || view === 'Reportes') && (
          <section className={box}>
            <h2 className="text-lg font-bold">Ventas de la semana</h2>
            <ul className="mt-3 grid grid-cols-7 gap-1.5 sm:gap-4" aria-label="Ventas de ejemplo por día">
              {[...salesExample, sales].map((cents, i) => (
                <li className="flex min-w-0 flex-col items-center justify-end gap-1 text-center text-[10px] sm:text-xs" key={i}>
                  <span className="font-semibold tabular-nums">${(cents / 100).toFixed(2)}</span>
                  <div className="flex h-28 w-full max-w-16 items-end rounded-md bg-muted" aria-hidden>
                    <div className="w-full rounded-md bg-primary" style={{ height: Math.max(2, Math.min(100, cents / Math.max(8500, sales) * 100)) + '%' }} />
                  </div>
                  <span className="text-muted-foreground">{['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Hoy'][i]}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {portal && latest && <div role="status" className={box}>Pedido de prueba #{latest.id} · {latest.status} · {money(latest.amount)}</div>}
        {(portal || view === 'POS' || view === 'Productos') && (
          <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
            <section className="grid content-start gap-3 sm:grid-cols-2" aria-label="Catálogo">
              {products.map((product, index) => <article key={product.name} className={box}>
                <h2 className="text-lg font-bold">{product.name}</h2>
                {portal ? <p className="mt-2">{money(product.prices[1])}</p> : <dl className="my-3 grid grid-cols-3 gap-2 text-sm">
                  {rates.map((rate, i) => <div key={rate}><dt className="text-muted-foreground">{rate}</dt><dd className="font-semibold">{money(product.prices[i])}</dd></div>)}
                </dl>}
                {(portal || view === 'POS') && <Button className="mt-3" onClick={() => add(index)} aria-label={'Agregar ' + product.name}>Agregar</Button>}
              </article>)}
            </section>
            {(portal || view === 'POS') && <form className={box + ' space-y-4'} onSubmit={(event) => {
              event.preventDefault()
              if (portal) submitOrder()
              else if (turnOpen) { setSales(sales + total(posCart)); setPosCart([]) }
            }}>
              <h2 className="text-lg font-bold">{portal ? 'Tu pedido' : 'Carrito de caja'}</h2>
              {cart.map((row) => <div className="space-y-2 border-b border-border pb-3" key={row.product}>
                <div className="flex items-center justify-between gap-2">
                  <span>{row.qty} × {products[row.product].name}</span>
                  <Button type="button" size="sm" variant="outline" onClick={() => setCart(cart.flatMap((line) => line.product !== row.product ? [line] : line.qty > 1 ? [{ ...line, qty: line.qty - 1 }] : []))} aria-label={'Quitar una unidad de ' + products[row.product].name}>−</Button>
                </div>
                {!portal && <div className="flex flex-wrap gap-1" aria-label={'Tarifa de ' + products[row.product].name}>{rates.map((rate, index) =>
                  <Button key={rate} type="button" size="sm" variant={row.rate === index ? 'default' : 'outline'} aria-pressed={row.rate === index} onClick={() => setCart(cart.map((line) => line.product === row.product ? { ...line, rate: index } : line))}>{rate}</Button>)}</div>}
              </div>)}
              {portal && <div className="grid gap-3">
                <label className="grid gap-1 text-sm">Dirección de ejemplo<input className={input} required defaultValue="Av. Principal, casa 12" /></label>
                <fieldset className="flex flex-wrap gap-2">
                  <legend className="mb-1 text-sm">Forma de pago</legend>
                  {['Al recibir', 'Pago móvil'].map((method) => <Button key={method} size="sm" type="button" variant={payment === method ? 'default' : 'outline'} onClick={() => setPayment(method)}>{method}</Button>)}
                </fieldset>
                {payment === 'Pago móvil' && <label className="grid gap-1 text-sm">Referencia ficticia<input className={input} required inputMode="numeric" defaultValue="123456" /></label>}
              </div>}
              <p className="text-xl font-bold">Total {money(total(cart))}</p>
              <Button type="submit" disabled={!cart.length || (!portal && !turnOpen)}>{portal ? 'Hacer pedido de prueba' : 'Simular cobro'}</Button>
              {!portal && <p role="status" className="text-sm text-muted-foreground">{turnOpen ? 'Cobrado en este turno: ' + money(sales) : 'Caja cerrada'}</p>}
            </form>}
          </div>
        )}
        {!portal && (view === 'Pedidos' || view === 'Despacho') && <section className="grid gap-3 lg:grid-cols-2" aria-label="Pedidos de prueba">
          {orders.map((order) => <article className={box + ' space-y-2'} key={order.id}>
            <h2 className="text-lg font-bold">Pedido #{order.id} · {order.status}</h2>
            <p>{order.detail} · {money(order.amount)}</p>
            {order.status !== 'Entregado' && <Button onClick={() => setOrders(orders.map((item) => item.id === order.id ? { ...item, status: item.status === 'Pendiente' ? 'En reparto' : 'Entregado' } : item))}>{order.status === 'Pendiente' ? 'Despachar' : 'Confirmar entrega'}</Button>}
          </article>)}
        </section>}
        {!portal && view === 'Caja' && <section className={box + ' space-y-4'}>
          <p className="font-bold">{turnOpen ? 'Caja principal · Turno abierto' : 'Caja principal · Turno cerrado'}</p>
          {turnOpen ? <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); setResult(Math.round(Number(counted) * 100) - sales); setTurnOpen(false) }}>
            <label className="grid gap-1 text-sm">Efectivo contado en USD<input className={input} type="number" min="0" step="0.01" required value={counted} onChange={(event) => setCounted(event.target.value)} /></label>
            <Button type="submit">Simular cierre ciego</Button>
          </form> : <p role="status">Diferencia del cierre: {money(result ?? 0)}</p>}
        </section>}
        {!portal && examples[view] && <section className={box}><ul className="divide-y divide-border">
          {examples[view]?.map((entry) => <li className="py-3" key={entry}>{entry}</li>)}
        </ul></section>}
        {(portal || screenPreviews[view]) && (
          <details className={box}>
            <summary className="cursor-pointer font-semibold">Ver la pantalla del sistema</summary>
            <img className="mx-auto mt-4 h-auto max-h-[75svh] w-auto max-w-full rounded-lg" loading="lazy" src={'/landing/' + (portal ? 'portal' : screenPreviews[view]) + '.webp'} alt={portal ? 'Portal de pedidos en un celular' : 'Pantalla de ' + view + ' de LlenApp'} />
          </details>
        )}
      </main>
    </div>
  )
}

