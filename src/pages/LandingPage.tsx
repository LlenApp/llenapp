import { useEffect } from 'react'
import { Link } from 'react-router'
import {
  ArrowRight,
  Check,
  ClipboardList,
  DollarSign,
  Droplets,
  FlaskConical,
  Receipt,
  ShieldCheck,
  Smartphone,
  Truck,
  Vault,
} from 'lucide-react'
import { LlenappWordmark } from '@/components/Logo'
import { InstallAppButton } from '@/components/InstallAppButton'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'

const FEATURES = [
  {
    icon: Receipt,
    title: 'Punto de venta en 15 segundos',
    text: 'Atajos F1–F9, desbloqueo por PIN de 4 dígitos por vendedor y nota digital numerada con código QR.',
  },
  {
    icon: DollarSign,
    title: 'Dólares, Bolívares y tasa BCV al día',
    text: 'Precios base en USD con sincronización BCV. Cobros mixtos en Punto, Pago móvil, Efectivo $/Bs y USDT.',
  },
  {
    icon: Droplets,
    title: 'Control real de litros y hielo',
    text: 'Tanques de agua cruda y filtrada, descarga de cisterna, traspasos, lotes de hielo y descuento por recarga.',
  },
  {
    icon: Vault,
    title: 'Turnos de caja a ciegas',
    text: 'Apertura de fondo, gastos del día, arqueo ciego por divisa al cerrar y verificación de Pago móvil.',
  },
  {
    icon: Smartphone,
    title: 'Portal web propio sin contraseñas',
    text: 'Tus clientes entran a llenapp.com/tu-planta, eligen zona y turno, suben comprobante y siguen su pedido.',
  },
  {
    icon: Truck,
    title: 'Despacho, botellones y recompra',
    text: 'Tablero por chofer, app móvil de reparto, control de envases prestados y recordatorios por WhatsApp.',
  },
]

const BASE_ITEMS = [
  'Punto de venta rápido con PIN por vendedor y modo offline',
  'Tasa BCV automática y cobros mixtos ($ / Bs / USDT)',
  'Inventario físico de tanques crudos, filtrados y hielo',
  'Turnos de caja con cierre a ciegas y revisión de Pago móvil',
  'Notas de entrega numeradas con verificación QR',
  'Reportes Excel/CSV por día, producto, vendedor y auditoría',
]

const PRO_ITEMS = [
  'Todo lo incluido en el Plan Básico',
  'Portal web propio (llenapp.com/tu-planta) + afiche y etiquetas QR',
  'Recepción y validación de comprobantes de Pago móvil y USDT',
  'Tablero de despacho, manifiesto de carga y vista móvil del chofer',
  'CRM de clientes, control de botellones y recompra por WhatsApp',
  'Bitácora sanitaria de calidad (TDS, pH, cloro) y mantenimiento',
]

const CURRENT_YEAR = new Date().getFullYear()

function LiquidTubeMini({ label, pct, liters }: { label: string; pct: number; liters: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-secondary/50 p-3">
      <div className="relative h-14 w-5 shrink-0 overflow-hidden rounded-full border-2 border-foreground/80 bg-card">
        <div
          className="absolute inset-x-0 bottom-0 bg-primary transition-[height]"
          style={{ height: `${pct}%` }}
        />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{label}</p>
        <p className="mt-0.5 font-display text-lg font-extrabold leading-none tabular-nums">{pct}%</p>
        <p className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">{liters}</p>
      </div>
    </div>
  )
}

export function LandingPage() {
  useEffect(() => {
    document.title = 'LlenApp · ERP para plantas de agua'
  }, [])

  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="sticky top-0 z-10 border-b bg-card/95 backdrop-blur-md safe-top">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 md:px-8">
          <Link to="/" className="inline-flex shrink-0 items-center text-foreground">
            <LlenappWordmark size="md" />
          </Link>
          <nav className="hidden items-center gap-6 text-sm font-medium text-muted-foreground md:flex" aria-label="Secciones">
            <a href="#funciones" className="transition-colors hover:text-foreground">Funciones</a>
            <a href="#planes" className="transition-colors hover:text-foreground">Planes</a>
            <a href="mailto:ventas@llenapp.com" className="transition-colors hover:text-foreground">Contacto</a>
          </nav>
          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="hidden md:block">
              <ThemeToggle />
            </div>
            <InstallAppButton variant="outline" size="sm" label="Instalar" />
            <Button asChild size="sm" className="font-bold">
              <Link to="/login">Entrar al sistema</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-12 md:px-8 md:py-20">
        {/* Hero + Live Brand Preview */}
        <section className="grid items-center gap-10 lg:grid-cols-[1.15fr_0.85fr] lg:gap-12">
          <div className="space-y-6">
            <span className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3.5 py-1 text-xs font-semibold text-primary">
              <span className="size-1.5 rounded-full bg-primary" aria-hidden />
              ERP especializado para plantas purificadoras y embotelladoras
            </span>
            <h1 className="font-display text-3xl leading-[1.06] font-extrabold tracking-tight sm:text-4xl md:text-5xl">
              Controla cada litro, cada botellón y cada bolívar de tu planta.
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-muted-foreground md:text-lg">
              Instálalo como programa en la PC del llenadero y en tu teléfono. Funciona incluso cuando falla el internet, calcula con tasa BCV y recibe pedidos a domicilio sin contraseñas.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button asChild size="lg" className="h-12 rounded-xl px-6 font-bold">
                <a href="#planes">
                  Ver planes <ArrowRight className="size-4" aria-hidden />
                </a>
              </Button>
              <InstallAppButton variant="outline" size="lg" label="Instalar en este equipo" className="h-12 rounded-xl" />
              <Button asChild variant="ghost" size="lg" className="h-12 rounded-xl">
                <Link to="/login">Ya tengo cuenta</Link>
              </Button>
            </div>
          </div>

          {/* Visual ERP Preview Card (Manual de Marca v1.0: Tinta, marfil y un solo azul) */}
          <div className="rounded-2xl border bg-card p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3 border-b pb-4">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">Pulso de planta en vivo</p>
                <p className="mt-0.5 font-display text-lg font-extrabold tracking-tight">Planta Central</p>
              </div>
              <span className="rounded-full border border-border bg-secondary px-3 py-1 font-mono text-[11px] font-semibold text-muted-foreground">
                POS + Delivery
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-xl border border-primary/40 bg-primary/[0.06] p-3.5">
                <p className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">Vendido hoy</p>
                <p className="mt-1 font-display text-2xl font-extrabold tracking-tight tabular-nums">$342,50</p>
                <p className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">184 recargas · 19L</p>
              </div>
              <div className="rounded-xl border border-border bg-secondary/40 p-3.5">
                <p className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">Pedidos hoy</p>
                <p className="mt-1 font-display text-2xl font-extrabold tracking-tight tabular-nums">26</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">22 entregados · 4 en ruta</p>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <LiquidTubeMini label="Agua filtrada" pct={84} liters="4.200 L / 5.000 L" />
              <LiquidTubeMini label="Agua cruda" pct={62} liters="6.200 L / 10.000 L" />
            </div>

            <div className="mt-4 flex items-center justify-between border-t pt-3.5 text-xs text-muted-foreground">
              <span>Cierre ciego + Auditoría</span>
              <span className="inline-flex items-baseline gap-1.5">
                <span>Con tecnología</span>
                <LlenappWordmark size="sm" className="text-foreground" />
              </span>
            </div>
          </div>
        </section>

        {/* Key metrics strip */}
        <section className="mt-14 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: 'En el llenadero', value: '< 15 seg', sub: 'por venta con F1–F9 y PIN', icon: Receipt },
            { label: 'Multimoneda real', value: 'USD + BCV', sub: 'vuelto combinado y tasa congelada', icon: DollarSign },
            { label: 'Pedidos directos', value: '/tu-planta', sub: 'enlace propio con QR imprimible', icon: ClipboardList },
            { label: 'Calidad sanitaria', value: 'TDS · pH · Cl', sub: 'bitácora y auditoría inmutable', icon: FlaskConical },
          ].map((m) => (
            <div key={m.label} className="rounded-2xl border bg-card p-5 transition-colors hover:border-primary/40">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">{m.label}</span>
                <span className="flex size-8 items-center justify-center rounded-lg border bg-secondary text-primary">
                  <m.icon className="size-4" aria-hidden />
                </span>
              </div>
              <p className="mt-2.5 font-display text-xl font-extrabold tracking-tight tabular-nums">{m.value}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{m.sub}</p>
            </div>
          ))}
        </section>

        {/* Features */}
        <section id="funciones" className="mt-20 scroll-mt-24">
          <div className="mb-8 max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.08em] text-primary uppercase">Operación completa</p>
            <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight md:text-3xl">Hecho para cómo opera una planta real</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground md:text-base">
              Desde el camión cisterna que descarga agua cruda hasta el motorizado que cobra en la puerta del cliente y recoge los botellones vacíos.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <article key={f.title} className="flex flex-col rounded-2xl border bg-card p-6 transition-colors hover:border-primary/40">
                <span className="inline-flex size-10 items-center justify-center rounded-xl border border-border bg-secondary text-primary">
                  <f.icon className="size-5" aria-hidden />
                </span>
                <h3 className="mt-4 font-display text-base font-extrabold tracking-tight">{f.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{f.text}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Plans */}
        <section id="planes" className="mt-20 scroll-mt-24">
          <div className="mb-8 max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.08em] text-primary uppercase">Planes transparentes</p>
            <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight md:text-3xl">Dos planes claros según tu operación</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground md:text-base">
              Incluye instalación inicial, carga de tu catálogo y acompañamiento para dejar tu planta operando el mismo día.
            </p>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="flex flex-col justify-between rounded-2xl border bg-card p-6 sm:p-7">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-extrabold tracking-tight">Plan Básico</h3>
                  <Badge variant="secondary">Solo Planta</Badge>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Ideal para llenaderos con venta directa en mostrador, control de litros y caja ciega.
                </p>
                <div className="mt-5 flex flex-wrap items-baseline gap-2 border-y py-4">
                  <span className="font-display text-3xl font-extrabold tracking-tight tabular-nums">$15 – $20</span>
                  <span className="text-xs font-medium text-muted-foreground">/ mes · pago único de instalación</span>
                </div>
                <ul className="mt-5 space-y-3 text-sm">
                  {BASE_ITEMS.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                      <span className="leading-snug">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Button asChild variant="outline" className="mt-7 h-11 w-full rounded-xl font-semibold">
                <Link to="/login">Comenzar con Plan Básico</Link>
              </Button>
            </div>

            <div className="flex flex-col justify-between rounded-2xl border-2 border-primary bg-card p-6 sm:p-7">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-extrabold tracking-tight">Plan Pro</h3>
                  <Badge variant="info">Planta + Delivery Web</Badge>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Para plantas que reparten a domicilio, prestan botellones y reciben pedidos desde el celular.
                </p>
                <div className="mt-5 flex flex-wrap items-baseline gap-2 border-y py-4">
                  <span className="font-display text-3xl font-extrabold tracking-tight tabular-nums">$35 – $45</span>
                  <span className="text-xs font-medium text-muted-foreground">/ mes · incluye portal y QR</span>
                </div>
                <ul className="mt-5 space-y-3 text-sm">
                  {PRO_ITEMS.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                      <span className="leading-snug">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Button asChild className="mt-7 h-11 w-full rounded-xl font-bold">
                <Link to="/login">
                  Activar Plan Pro <ArrowRight className="size-4" aria-hidden />
                </Link>
              </Button>
            </div>
          </div>
        </section>

        {/* Security note */}
        <section className="mt-16 rounded-2xl border bg-card p-6 sm:p-7 md:flex md:items-center md:justify-between md:gap-6">
          <div className="flex items-start gap-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary">
              <ShieldCheck className="size-5" aria-hidden />
            </span>
            <div>
              <h2 className="text-base font-extrabold tracking-tight">Tus números y respaldos bajo llave</h2>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">
                Cada planta opera en su espacio aislado con seguridad de base de datos, auditoría inmutable y respaldo diario cifrado.
              </p>
            </div>
          </div>
          <div className="mt-5 shrink-0 md:mt-0">
            <Button asChild className="h-11 w-full rounded-xl px-5 font-bold md:w-auto">
              <Link to="/login">Entrar al panel</Link>
            </Button>
          </div>
        </section>
      </main>

      <footer className="border-t bg-card py-8">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 md:flex-row md:items-center md:justify-between md:px-8">
          <div className="space-y-1.5">
            <Link to="/" className="inline-flex items-center text-foreground">
              <LlenappWordmark size="sm" />
            </Link>
            <p className="text-xs text-muted-foreground">
              ERP operativo no fiscal para plantas purificadoras y embotelladoras de agua.
            </p>
          </div>

          <div className="flex flex-col gap-3 text-xs text-muted-foreground md:items-end">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <a href="#funciones" className="transition-colors hover:text-foreground">Funciones</a>
              <a href="#planes" className="transition-colors hover:text-foreground">Planes</a>
              <Link to="/login" className="transition-colors hover:text-foreground">Entrar al sistema</Link>
              <a href="mailto:ventas@llenapp.com" className="transition-colors hover:text-foreground">ventas@llenapp.com</a>
              <a href="mailto:ayuda@llenapp.com" className="transition-colors hover:text-foreground">ayuda@llenapp.com</a>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span>© {CURRENT_YEAR} LlenApp · Todos los derechos reservados</span>
              <div className="md:hidden">
                <ThemeToggle />
              </div>
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}
