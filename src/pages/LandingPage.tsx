import { Link } from 'react-router'
import { Check, ClipboardList, DollarSign, Droplets, FlaskConical, Receipt, ShieldCheck, Smartphone, Truck, Vault } from 'lucide-react'
import { LlenappWordmark, Logo } from '@/components/Logo'
import { InstallAppButton } from '@/components/InstallAppButton'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

const FEATURES = [
  {
    icon: Receipt,
    tone: 'bg-mod-ventas-soft text-mod-ventas',
    title: 'Punto de venta en 15 segundos',
    text: 'Atajos F1–F9, desbloqueo por PIN de 4 dígitos para cada vendedor en planta y nota digital con código QR.',
  },
  {
    icon: DollarSign,
    tone: 'bg-mod-caja-soft text-mod-caja',
    title: 'Dólares, Bolívares y tasa BCV al día',
    text: 'Precios base en USD con conversión automática BCV. Cobros mixtos en Punto, Pago móvil, Efectivo $/Bs y USDT.',
  },
  {
    icon: Droplets,
    tone: 'bg-mod-inventario-soft text-mod-inventario',
    title: 'Control real de litros y hielo',
    text: 'Tanques de agua cruda y filtrada, entrada de cisterna, traspasos, lotes de hielo y descuento exacto por recarga.',
  },
  {
    icon: Vault,
    tone: 'bg-mod-caja-soft text-mod-caja',
    title: 'Turnos de caja a ciegas',
    text: 'Apertura de fondo, gastos del día, conteo ciego al cerrar y conciliación de referencias de Pago móvil.',
  },
  {
    icon: Smartphone,
    tone: 'bg-mod-pedidos-soft text-mod-pedidos',
    title: 'Enlace propio para pedir sin cuenta',
    text: 'Tus clientes entran a llenapp.com/tu-planta, eligen zona y turno, suben su comprobante y siguen su pedido.',
  },
  {
    icon: Truck,
    tone: 'bg-mod-clientes-soft text-mod-clientes',
    title: 'Despacho, envases y recompra',
    text: 'Tablero de reparto por chofer, control de botellones prestados y avisos de recompra listos para abrir en WhatsApp.',
  },
]

const BASE_ITEMS = [
  'Punto de venta rápido con PIN por vendedor',
  'Tasa BCV automática y pagos mixtos ($ / Bs / USDT)',
  'Inventario de tanques crudos, filtrados y lotes de hielo',
  'Turnos de caja con cierre a ciegas y verificación de Pago móvil',
  'Notas de entrega numeradas con verificación QR',
  'Reportes por día, producto, vendedor y auditoría inmutable',
]

const PRO_ITEMS = [
  'Todo lo incluido en el plan Base',
  'Portal web propio (llenapp.com/tu-planta) sin pedir clave al cliente',
  'Recepción de comprobantes de Pago móvil y USDT',
  'Tablero de despacho, manifiesto de carga y vista móvil del repartidor',
  'Base de clientes, control de botellones y recordatorios por WhatsApp',
  'Bitácora de calidad del agua (TDS, pH, cloro) y mantenimiento',
]

const CURRENT_YEAR = new Date().getFullYear()

export function LandingPage() {
  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="sticky top-0 z-10 border-b bg-card">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 md:px-8">
          <Logo name="Llenapp" />
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden md:block">
              <ThemeToggle />
            </div>
            <InstallAppButton variant="outline" size="sm" label="Instalar" />
            <Button asChild size="sm">
              <Link to="/login">Entrar al sistema</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-12 md:px-8 md:py-20">
        {/* Hero */}
        <section className="max-w-3xl space-y-5">
          <Badge variant="info">ERP para embotelladoras y plantas purificadoras</Badge>
          <h1 className="font-display text-3xl leading-tight font-extrabold tracking-tight md:text-5xl md:leading-[1.08]">
            Controla cada litro, cada botellón y cada bolívar de tu planta.
          </h1>
          <p className="max-w-2xl text-base text-muted-foreground md:text-lg">
            Instálalo como programa en la laptop del llenadero y en tu teléfono. Funciona aún cuando falla el internet, calcula con tasa BCV y recibe pedidos a domicilio en una sola pantalla.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button asChild size="lg">
              <a href="#planes">Ver planes</a>
            </Button>
            <InstallAppButton variant="outline" size="lg" label="Instalar en este equipo" />
            <Button asChild variant="ghost" size="lg">
              <Link to="/login">Ya tengo cuenta</Link>
            </Button>
          </div>
        </section>

        {/* Preview metrics strip */}
        <section className="mt-12 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border bg-card p-4 shadow-e1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground">En el llenadero</span>
              <Receipt className="size-4 text-mod-ventas" aria-hidden />
            </div>
            <p className="mt-2 text-xl font-extrabold tabular-nums">&lt; 15 seg</p>
            <p className="mt-0.5 text-xs text-muted-foreground">por venta con teclado F1–F9 y PIN</p>
          </div>
          <div className="rounded-lg border bg-card p-4 shadow-e1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground">Multimoneda real</span>
              <DollarSign className="size-4 text-mod-caja" aria-hidden />
            </div>
            <p className="mt-2 text-xl font-extrabold">USD + Bs BCV</p>
            <p className="mt-0.5 text-xs text-muted-foreground">vuelto combinado y tasa congelada</p>
          </div>
          <div className="rounded-lg border bg-card p-4 shadow-e1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground">Pedidos directos</span>
              <ClipboardList className="size-4 text-mod-pedidos" aria-hidden />
            </div>
            <p className="mt-2 font-mono text-base font-bold">/tu-planta</p>
            <p className="mt-0.5 text-xs text-muted-foreground">enlace corto con QR para tus clientes</p>
          </div>
          <div className="rounded-lg border bg-card p-4 shadow-e1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-muted-foreground">Calidad y respaldo</span>
              <FlaskConical className="size-4 text-mod-inventario" aria-hidden />
            </div>
            <p className="mt-2 text-xl font-extrabold">TDS · pH · Cloro</p>
            <p className="mt-0.5 text-xs text-muted-foreground">y auditoría que nadie puede borrar</p>
          </div>
        </section>

        {/* Features */}
        <section className="mt-16">
          <div className="mb-8 max-w-2xl">
            <h2 className="text-2xl font-extrabold tracking-tight md:text-3xl">Hecho para cómo opera una planta real</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Desde el camión cisterna que descarga agua cruda hasta el motorizado que cobra en la puerta del cliente y recoge los botellones vacíos.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <article key={f.title} className="rounded-lg border bg-card p-5 shadow-e1">
                <span className={`inline-flex size-10 items-center justify-center rounded-md ${f.tone}`}>
                  <f.icon className="size-5" aria-hidden />
                </span>
                <h3 className="mt-4 text-base font-bold">{f.title}</h3>
                <p className="mt-1.5 text-sm text-muted-foreground">{f.text}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Plans */}
        <section id="planes" className="mt-16 scroll-mt-20">
          <div className="mb-8 max-w-2xl">
            <h2 className="text-2xl font-extrabold tracking-tight md:text-3xl">Dos planes claros según tu operación</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Empieza ordenando tu llenadero en planta o activa toda la operación de reparto a domicilio y pedidos web.
            </p>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="flex flex-col justify-between rounded-lg border bg-card p-6 shadow-e1">
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="text-xl font-extrabold">Plan Base</h3>
                  <Badge variant="secondary">Planta / Llenadero</Badge>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">Ideal para plantas con venta directa en mostrador y llenadero.</p>
                <ul className="mt-6 space-y-2.5 text-sm">
                  {BASE_ITEMS.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-lg border-2 border-primary bg-card p-6 shadow-e1">
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="text-xl font-extrabold">Plan Pro</h3>
                  <Badge variant="info">Planta + Delivery Web</Badge>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">Para plantas que reparten a domicilio, prestan envases y reciben pedidos por celular.</p>
                <ul className="mt-6 space-y-2.5 text-sm">
                  {PRO_ITEMS.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Security note */}
        <section className="mt-16 rounded-lg border bg-card p-6 md:flex md:items-center md:justify-between md:gap-6">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground">
              <ShieldCheck className="size-5" aria-hidden />
            </span>
            <div>
              <h2 className="text-base font-bold">Tus números y respaldos bajo llave</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Las ventas cerradas no se pueden borrar a escondidas, cada cambio queda en auditoría y tus datos cuentan con respaldo diario cifrado.
              </p>
            </div>
          </div>
          <div className="mt-4 shrink-0 md:mt-0">
            <Button asChild>
              <Link to="/login">Entrar al panel</Link>
            </Button>
          </div>
        </section>
      </main>

      <footer className="border-t bg-card py-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 text-xs text-muted-foreground md:px-8">
          <span className="inline-flex items-center gap-2">
            <LlenappWordmark size="sm" className="text-foreground" />
            <span>· © {CURRENT_YEAR} ERP para embotelladoras</span>
          </span>
          <div className="md:hidden">
            <ThemeToggle />
          </div>
        </div>
      </footer>
    </div>
  )
}
