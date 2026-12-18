import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Logo, LlenappWordmark } from '@/components/Logo'
import { Select } from '@/components/Field'
import { DemoPlantModules } from './DemoPlantModules'
import { ClipboardList, PackageCheck } from 'lucide-react'
import { KpiCard } from '@/components/KpiCard'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

const initialProducts = [
  { name: 'Recarga 19 L', prices: [200, 250, 175] },
  { name: 'Recarga 12 L', prices: [150, 190, 125] },
  { name: 'Agua 5 L', prices: [120, 150, 100] },
  { name: 'Bolsa de hielo', prices: [210, 250, 180] },
]
const rates = ['Planta', 'Delivery', 'Mayor']
const salesExample = [4200, 5800, 4900, 7600, 6400, 8500]
const views = ['Inicio', 'Pedidos', 'Despacho', 'POS', 'Caja', 'Productos', 'Clientes', 'Agua', 'Calidad', 'Pago móvil', 'Reportes', 'Personal', 'Empresa', 'Auditoría'] as const
type Cart = { product: number; rate: number; qty: number }[]
type Order = { id: number; detail: string; amount: number; status: 'Pendiente' | 'En reparto' | 'Entregado' }
const initialOrders: Order[] = [{ id: 1, detail: '2 × Recarga 19 L', amount: 500, status: 'Pendiente' }]
const money = (cents: number) => new Intl.NumberFormat('es-VE', { style: 'currency', currency: 'USD' }).format(cents / 100)
const total = (cart: Cart, products: typeof initialProducts) => cart.reduce((sum, row) => sum + row.qty * products[row.product].prices[row.rate], 0)
const box = 'rounded-2xl border border-border bg-card p-4 sm:p-6'
const input = 'h-10 rounded-lg border border-border bg-background px-3'

export function DemoPage() {
  const [params, setParams] = useSearchParams()
  const portal = params.get('vista') === 'portal'
  const view = views.find((item) => item === params.get('modulo')) ?? 'Inicio'
  const [products, setProducts] = useState(initialProducts)
  const [activity, setActivity] = useState<string[]>(['Apertura de Caja principal'])
  const log = (entry: string) => setActivity((old) => [entry, ...old])
  const [salesHistory, setSalesHistory] = useState<{ detail: string; amount: number; payment: string }[]>([])
  const [posPayment, setPosPayment] = useState('Efectivo USD')
  const [shiftStart, setShiftStart] = useState(0)
  const [cashStart, setCashStart] = useState(0)
  const [orders, setOrders] = useState<Order[]>(initialOrders)
  const [portalCart, setPortalCart] = useState<Cart>([])
  const [posCart, setPosCart] = useState<Cart>([])
  const [tracking, setTracking] = useState<number>()
  const [sales, setSales] = useState(0)
  const [turnOpen, setTurnOpen] = useState(true)
  const [counted, setCounted] = useState('')
  const [result, setResult] = useState<number | null>(null)
  const [payment, setPayment] = useState('Al recibir')
  const describe = (rows: Cart) => rows.map((row) => row.qty + ' × ' + products[row.product].name).join(', ')
  const setCart = portal ? setPortalCart : setPosCart
  const cart = portal ? portalCart : posCart
  const latest = orders.find((order) => order.id === tracking)
  const add = (product: number) => setCart((old) => old.some((row) => row.product === product)
    ? old.map((row) => row.product === product ? { ...row, qty: row.qty + 1 } : row)
    : [...old, { product, qty: 1, rate: portal ? 1 : 0 }])

  function createOrder(detail: string, amount: number) {
    const id = orders.length + 1
    setOrders((old) => [...old, { id, detail, amount, status: 'Pendiente' }])
    log('Nuevo pedido #' + id)
    return id
  }

  function submitOrder() {
    setTracking(createOrder(describe(portalCart), total(portalCart, products)))
    setPortalCart([])
  }

  function recordSale() {
    const amount = total(posCart, products)
    setSales((old) => old + amount)
    setSalesHistory((old) => [{ detail: describe(posCart), amount, payment: posPayment }, ...old])
    log('Venta de mostrador · ' + money(amount))
    setPosCart([])
  }

  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-screen-2xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-8">
          <a href="/?landing" aria-label="Volver a LlenApp"><LlenappWordmark /></a>
          <div className="flex flex-wrap gap-2" aria-label="Vista de la demo">
            <Button variant={portal ? 'outline' : 'default'} onClick={() => setParams({})}>Panel de la planta</Button>
            <Button variant={portal ? 'default' : 'outline'} onClick={() => setParams({ vista: 'portal' })}>Portal del cliente</Button>
          </div>
        </div>
      </header>
      <div className={portal ? '' : 'mx-auto grid max-w-screen-2xl md:grid-cols-[15rem_minmax(0,1fr)]'}>
        {!portal && (
          <aside className="border-b border-border bg-card p-4 md:min-h-[calc(100svh-73px)] md:border-b-0 md:border-r">
            <Logo name="Agua Cristalina" className="mb-4 hidden md:flex" />
            <nav aria-label="Módulos de la planta" className="flex gap-2 overflow-x-auto md:flex-col">
              {views.map((item) => <Button asChild key={item} size="sm" variant={view === item ? 'default' : 'ghost'} className="shrink-0 justify-start">
                <Link to={item === 'Inicio' ? '/demo' : '/demo?modulo=' + encodeURIComponent(item)} aria-current={view === item ? 'page' : undefined}>{item === 'POS' ? 'Punto de venta' : item}</Link>
              </Button>)}
            </nav>
          </aside>
        )}
      <main className={portal ? 'mx-auto max-w-5xl space-y-5 p-4 sm:p-8' : 'min-w-0 space-y-5 p-4 sm:p-8'}>
        <p className="rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm">Estás en la demo de Agua Cristalina. Usa datos ficticios. Los cambios se borran al recargar.</p>
        <h1 className="font-display text-3xl font-extrabold">{portal ? 'Haz tu pedido' : view === 'Inicio' ? 'Panel de la planta' : view === 'POS' ? 'Punto de venta' : view}</h1>
        {!portal && (view === 'Inicio' || view === 'Reportes') && (
          <section className="grid gap-3 sm:grid-cols-3">
            <KpiCard highlight label="Ventas de la sesión" value={money(sales)} sub={salesHistory.length + ' venta(s) en la demo'} />
            <KpiCard label="Pedidos pendientes" icon={ClipboardList} value={String(orders.filter((order) => order.status === 'Pendiente').length)} />
            <KpiCard label="Entregados" icon={PackageCheck} value={String(orders.filter((order) => order.status === 'Entregado').length)} />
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
        {portal && latest && <div role="status" className={box + ' flex flex-wrap items-center gap-3'}>
          <span>Pedido de prueba #{latest.id} · {money(latest.amount)}</span>
          <Badge variant={latest.status === 'Entregado' ? 'success' : latest.status === 'En reparto' ? 'info' : 'warning'}>{latest.status}</Badge>
        </div>}
        {(portal || view === 'POS' || view === 'Productos') && (
          <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
            <section className="grid content-start gap-3 sm:grid-cols-2" aria-label="Catálogo">
              {products.map((product, index) => <article key={index} className={box}>
                <h2 className="text-lg font-bold">{product.name}</h2>
                {portal ? <p className="mt-2 font-display text-2xl font-extrabold tabular-nums">{money(product.prices[1])}</p> : <dl className="my-3 grid gap-1 text-sm 2xl:grid-cols-3 2xl:gap-2">
                  {rates.map((rate, i) => <div key={rate} className="flex min-w-0 justify-between gap-2 2xl:block"><dt className="text-muted-foreground">{rate}</dt><dd className="font-semibold tabular-nums">{money(product.prices[i])}</dd></div>)}
                </dl>}
                {(portal || view === 'POS') && <Button className="mt-3" onClick={() => add(index)} aria-label={'Agregar ' + product.name}>Agregar</Button>}
              </article>)}
            </section>
            {(portal || view === 'POS') && <form className={box + ' space-y-4'} onSubmit={(event) => {
              event.preventDefault()
              if (portal) submitOrder()
              else if (turnOpen && posCart.length) recordSale()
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
              {!portal && <label className="grid gap-1 text-sm">Forma de pago
                <Select value={posPayment} onChange={(event) => setPosPayment(event.target.value)}>
                  <option>Efectivo USD</option><option>Efectivo Bs</option><option>Pago móvil</option><option>Transferencia</option>
                </Select>
              </label>}
              <p className="flex items-baseline justify-between gap-3">
                <span className="text-[12px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">Total</span>
                <span className="font-display text-4xl leading-none font-extrabold tracking-tight tabular-nums">{money(total(cart, products))}</span>
              </p>
              <Button type="submit" size="lg" className="bg-corriente w-full rounded-full text-white hover:bg-transparent hover:brightness-110 disabled:bg-none" disabled={!cart.length || (!portal && !turnOpen)}>{portal ? 'Hacer pedido de prueba' : 'Simular cobro'}</Button>
              {!portal && <p role="status" className="text-sm text-muted-foreground">{turnOpen ? 'Cobrado en este turno: ' + money(sales - shiftStart) : 'Caja cerrada'}</p>}
            </form>}
          </div>
        )}
        {!portal && view === 'Pedidos' && <form className={box + ' flex flex-wrap items-end gap-3'} onSubmit={(event) => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          const index = Number(form.get('product'))
          const qty = Number(form.get('qty'))
          createOrder(qty + ' × ' + products[index].name, qty * products[index].prices[1])
          event.currentTarget.reset()
        }}>
          <label className="grid gap-1 text-sm">Producto<Select name="product">{products.map((product, index) => <option key={index} value={index}>{product.name}</option>)}</Select></label>
          <label className="grid gap-1 text-sm">Cantidad<input name="qty" className={input} type="number" min="1" defaultValue="1" required /></label>
          <Button type="submit">Crear pedido manual</Button>
        </form>}
        {!portal && (view === 'Pedidos' || view === 'Despacho') && <section className="grid gap-3 lg:grid-cols-2" aria-label="Pedidos de prueba">
          {orders.map((order) => <article className={box + ' space-y-2'} key={order.id}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">Pedido #{order.id}</h2>
              <Badge variant={order.status === 'Entregado' ? 'success' : order.status === 'En reparto' ? 'info' : 'warning'}>{order.status}</Badge>
            </div>
            <p>{order.detail} · {money(order.amount)}</p>
            {order.status !== 'Entregado' && <Button onClick={() => {
              const status = order.status === 'Pendiente' ? 'En reparto' : 'Entregado'
              setOrders((old) => old.map((item) => item.id === order.id ? { ...item, status } : item))
              log('Pedido #' + order.id + ' · ' + status)
            }}>{order.status === 'Pendiente' ? 'Despachar' : 'Confirmar entrega'}</Button>}
          </article>)}
        </section>}
        {!portal && view === 'Caja' && <section className={box + ' space-y-4'}>
          <p className="font-bold">{turnOpen ? 'Caja principal · Turno abierto' : 'Caja principal · Turno cerrado'}</p>
          {turnOpen ? <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); setResult(Math.round(Number(counted) * 100) - (salesHistory.filter((sale) => sale.payment === 'Efectivo USD').reduce((sum, sale) => sum + sale.amount, 0) - cashStart)); setTurnOpen(false); log('Cierre de Caja principal') }}>
            <label className="grid gap-1 text-sm">Efectivo contado en USD<input className={input} type="number" min="0" step="0.01" required value={counted} onChange={(event) => setCounted(event.target.value)} /></label>
            <Button type="submit">Simular cierre ciego</Button>
          </form> : <div className="space-y-3">
            <p role="status">Diferencia del cierre: {money(result ?? 0)}</p>
            <Button onClick={() => {
              setShiftStart(sales)
              setCashStart(salesHistory.filter((sale) => sale.payment === 'Efectivo USD').reduce((sum, sale) => sum + sale.amount, 0))
              setCounted('')
              setTurnOpen(true)
              log('Apertura de Caja principal')
            }}>Abrir turno</Button>
          </div>}
        </section>}
        {!portal && view === 'Productos' && <form className={box + ' flex flex-wrap items-end gap-3'} onSubmit={(event) => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          const name = String(form.get('name')).trim()
          if (!name) return
          const prices = rates.map((rate) => Math.round(Number(form.get(rate)) * 100))
          setProducts((old) => [...old, { name, prices }])
          log('Producto agregado · ' + name)
          event.currentTarget.reset()
        }}>
          <label className="grid gap-1 text-sm">Nombre del producto<input name="name" className={input} required /></label>
          {rates.map((rate) => <label key={rate} className="grid gap-1 text-sm">Precio {rate} (USD)<input name={rate} type="number" min="0.01" step="0.01" className={input + ' w-28'} required /></label>)}
          <Button type="submit">Agregar producto</Button>
        </form>}
        {!portal && view === 'Reportes' && <section className={box + ' space-y-3'}>
          <h2 className="text-lg font-bold">Ventas de la sesión</h2>
          {!salesHistory.length && <p className="text-muted-foreground">Aún no hay ventas en esta sesión.</p>}
          <ul className="divide-y divide-border">
            {salesHistory.map((sale, index) => <li key={index} className="flex flex-wrap justify-between gap-2 py-3"><span>{sale.detail} · {sale.payment}</span><strong>{money(sale.amount)}</strong></li>)}
          </ul>
        </section>}
        <DemoPlantModules view={portal ? '' : view} activity={activity} log={log} />
      </main>
      </div>
    </div>
  )
}
