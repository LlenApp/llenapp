import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import {
  ArrowRight,
  Check,
  ChevronDown,
  ClipboardList,
  DollarSign,
  Droplets,
  FlaskConical,
  MessageCircle,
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
import { cn } from '@/lib/utils'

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

const FAQS = [
  {
    q: '¿Funciona si se va el internet en el llenadero?',
    a: 'Sí. El Punto de Venta guarda tus productos, precios y tasa del día en el equipo. Si falla el internet, sigues vendiendo sin parar y las ventas se sincronizan automáticamente apenas vuelve la conexión.',
  },
  {
    q: '¿LlenApp emite facturas fiscales del SENIAT?',
    a: 'No. LlenApp es un sistema administrativo y operativo NO FISCAL. Emite notas de entrega internas numeradas con código QR de verificación y leyenda "Documento no fiscal", sin sustituir máquinas fiscales ni imprentas autorizadas.',
  },
  {
    q: '¿Cómo se actualiza la tasa del BCV?',
    a: 'El sistema sincroniza la tasa oficial BCV automáticamente y también permite fijar una tasa manual si lo necesitas. Cada venta congela la tasa exacta con la que se cobró.',
  },
  {
    q: '¿Cómo piden mis clientes a domicilio?',
    a: 'Cada planta en Plan Pro recibe su propio enlace (llenapp.com/tu-planta) con afiche QR imprimible. El cliente elige productos, zona, turno y sube su referencia de Pago móvil o USDT sin descargar nada ni crear contraseñas.',
  },
]

const CURRENT_YEAR = new Date().getFullYear()

function LiquidTubeMini({ label, pct, liters }: { label: string; pct: number; liters: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border/80 bg-background/60 p-3.5">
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
  const [previewTab, setPreviewTab] = useState<'planta' | 'pos' | 'portal'>('planta')
  const [openFaq, setOpenFaq] = useState<number | null>(0)

  useEffect(() => {
    document.title = 'LlenApp · ERP para plantas de agua'
  }, [])

  return (
    <div className="relative min-h-svh overflow-x-clip bg-background text-foreground">
      {/* Subtle atmospheric glow (Azul llenado #2F7DFF) */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/2 h-[480px] w-[820px] -translate-x-1/2 rounded-full bg-primary/15 blur-[130px]"
      />

      <header className="sticky top-0 z-20 border-b border-border/70 bg-background/85 backdrop-blur-xl safe-top">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 md:px-8">
          <Link to="/" className="inline-flex shrink-0 items-center text-foreground">
            <LlenappWordmark size="md" />
          </Link>
          <nav className="hidden items-center gap-1 rounded-full border border-border/80 bg-card/80 p-1 text-xs font-semibold text-muted-foreground md:flex" aria-label="Secciones">
            <a href="#funciones" className="rounded-full px-3.5 py-1.5 transition-colors hover:text-foreground">Funciones</a>
            <a href="#planes" className="rounded-full px-3.5 py-1.5 transition-colors hover:text-foreground">Planes</a>
            <a href="#faq" className="rounded-full px-3.5 py-1.5 transition-colors hover:text-foreground">Preguntas</a>
            <a href="mailto:ventas@llenapp.com" className="rounded-full px-3.5 py-1.5 transition-colors hover:text-foreground">Contacto</a>
          </nav>
          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="hidden md:block">
              <ThemeToggle />
            </div>
            <InstallAppButton variant="outline" size="sm" label="Instalar" className="rounded-full" />
            <Button asChild size="sm" className="rounded-full px-4 font-bold">
              <Link to="/login">Entrar al sistema</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-6xl px-5 py-12 md:px-8 md:py-20">
        {/* Hero + Interactive Live Preview */}
        <section className="grid items-center gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:gap-12">
          <div className="space-y-6">
            <span className="inline-flex items-center gap-2 rounded-full border border-primary/35 bg-primary/10 px-3.5 py-1 text-xs font-semibold text-primary">
              <span className="size-1.5 rounded-full bg-primary" aria-hidden />
              ERP especializado para plantas purificadoras y embotelladoras
            </span>
            <h1 className="font-display text-3xl leading-[1.05] font-extrabold tracking-tight sm:text-4xl md:text-5xl">
              Controla cada litro, cada botellón y cada bolívar de tu planta.
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-muted-foreground md:text-lg">
              Instálalo en la PC del llenadero y en tu teléfono. Funciona incluso sin internet, calcula con tasa BCV y recibe pedidos a domicilio sin contraseñas.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button asChild size="lg" className="h-12 rounded-full px-7 font-bold">
                <a href="#planes">
                  Ver planes <ArrowRight className="size-4" aria-hidden />
                </a>
              </Button>
              <InstallAppButton variant="outline" size="lg" label="Instalar en este equipo" className="h-12 rounded-full px-5" />
              <Button asChild variant="ghost" size="lg" className="h-12 rounded-full px-5">
                <Link to="/login">Ya tengo cuenta</Link>
              </Button>
            </div>
          </div>

          {/* Interactive Live Preview Switcher */}
          <div className="rounded-3xl border border-border/90 bg-card/95 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 pb-4">
              <div>
                <p className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">Vista en vivo</p>
                <p className="mt-0.5 font-display text-base font-extrabold tracking-tight">Planta Central · Demo</p>
              </div>
              <div className="inline-flex rounded-full border border-border bg-background/80 p-1 text-[11px] font-semibold">
                {(
                  [
                    ['planta', 'Tanques'],
                    ['pos', 'POS'],
                    ['portal', 'Portal'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPreviewTab(key)}
                    className={cn(
                      'rounded-full px-3 py-1 transition-colors',
                      previewTab === key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {previewTab === 'planta' && (
              <div className="mt-4 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-primary/40 bg-primary/10 p-3.5">
                    <p className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">Vendido hoy</p>
                    <p className="mt-1 font-display text-2xl font-extrabold tracking-tight tabular-nums">$342,50</p>
                    <p className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">184 recargas · 19L</p>
                  </div>
                  <div className="rounded-2xl border border-border/80 bg-background/60 p-3.5">
                    <p className="text-[11px] font-semibold tracking-[0.06em] text-muted-foreground uppercase">Pedidos hoy</p>
                    <p className="mt-1 font-display text-2xl font-extrabold tracking-tight tabular-nums">26</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">22 entregados · 4 en ruta</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <LiquidTubeMini label="Agua filtrada" pct={84} liters="4.200 L / 5.000 L" />
                  <LiquidTubeMini label="Agua cruda" pct={62} liters="6.200 L / 10.000 L" />
                </div>
              </div>
            )}

            {previewTab === 'pos' && (
              <div className="mt-4 space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { name: 'Recarga 19L', key: 'F1', price: '$1,50', active: true, qty: 3 },
                    { name: 'Botellón nuevo', key: 'F2', price: '$12,00', active: false, qty: 0 },
                    { name: 'Bolsa de Hielo 5kg', key: 'F3', price: '$2,00', active: true, qty: 2 },
                    { name: 'Tapa + Precinto', key: 'F4', price: '$0,25', active: false, qty: 0 },
                  ].map((item) => (
                    <div
                      key={item.key}
                      className={cn(
                        'relative rounded-2xl border p-3',
                        item.active ? 'border-primary bg-primary/10' : 'border-border/80 bg-background/60',
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold">{item.name}</span>
                        <span className="rounded border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">{item.key}</span>
                      </div>
                      <p className="mt-2 font-display text-base font-extrabold tabular-nums">{item.price}</p>
                      {item.qty > 0 && (
                        <span className="absolute -top-2 -right-2 flex size-5 items-center justify-center rounded-full bg-primary font-mono text-[11px] font-bold text-primary-foreground">
                          {item.qty}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between rounded-2xl border border-border/80 bg-background/60 px-4 py-3">
                  <div>
                    <p className="text-[11px] text-muted-foreground uppercase">Total mixto (BCV 46,50)</p>
                    <p className="font-display text-lg font-extrabold tabular-nums">$8,50 · Bs. 395,25</p>
                  </div>
                  <span className="rounded-full bg-primary px-3.5 py-1.5 text-xs font-bold text-primary-foreground">
                    Cobrar ↵
                  </span>
                </div>
              </div>
            )}

            {previewTab === 'portal' && (
              <div className="mt-4 space-y-2.5">
                <div className="flex items-center justify-between rounded-2xl border border-border/80 bg-background/60 px-4 py-3">
                  <span className="font-mono text-xs font-semibold text-foreground">llenapp.com/planta-central</span>
                  <span className="rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                    Pedidos abiertos
                  </span>
                </div>
                <div className="rounded-2xl border border-border/80 bg-background/60 p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">3× Recarga Botellón 19L</span>
                    <span className="font-mono font-bold tabular-nums">$4,50</span>
                  </div>
                  <p className="mt-1.5 text-muted-foreground">Zona: Naguanagua · Turno: Tarde · Pago móvil ref. 482910</p>
                </div>
                <div className="flex items-center justify-between rounded-2xl border border-primary/40 bg-primary/10 px-4 py-2.5 text-xs">
                  <span className="font-semibold text-primary">Estado: En ruta con motorizado</span>
                  <span className="font-mono text-muted-foreground">QR #000142</span>
                </div>
              </div>
            )}

            <div className="mt-4 flex items-center justify-between border-t border-border/80 pt-3.5 text-xs text-muted-foreground">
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
            <div key={m.label} className="rounded-2xl border border-border/80 bg-card p-5 transition-colors hover:border-primary/40">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">{m.label}</span>
                <span className="flex size-8 items-center justify-center rounded-xl border border-border bg-secondary text-primary">
                  <m.icon className="size-4" strokeWidth={1.75} aria-hidden />
                </span>
              </div>
              <p className="mt-2.5 font-display text-xl font-extrabold tracking-tight tabular-nums">{m.value}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{m.sub}</p>
            </div>
          ))}
        </section>

        {/* Features */}
        <section id="funciones" className="mt-24 scroll-mt-24">
          <div className="mb-8 max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.08em] text-primary uppercase">Operación completa</p>
            <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight md:text-3xl">Hecho para cómo opera una planta real</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground md:text-base">
              Desde el camión cisterna que descarga agua cruda hasta el motorizado que cobra en la puerta del cliente y recoge los botellones vacíos.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <article key={f.title} className="flex flex-col rounded-2xl border border-border/80 bg-card p-6 transition-colors hover:border-primary/40">
                <span className="inline-flex size-10 items-center justify-center rounded-xl border border-border bg-secondary text-primary">
                  <f.icon className="size-5" strokeWidth={1.75} aria-hidden />
                </span>
                <h3 className="mt-4 font-display text-base font-extrabold tracking-tight">{f.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{f.text}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Plans (Forma AI-inspired dark glow + translucent cards + pill CTAs) */}
        <section id="planes" className="relative mt-24 scroll-mt-24 overflow-hidden rounded-[32px] border border-border/80 bg-card/60 px-5 py-12 sm:px-10 sm:py-16">
          <div
            aria-hidden
            className="pointer-events-none absolute -top-20 left-1/2 h-80 w-[620px] -translate-x-1/2 rounded-full bg-primary/20 blur-[110px]"
          />
          <p
            aria-hidden
            className="pointer-events-none mb-2 text-center font-display text-5xl font-extrabold tracking-tight text-foreground/[0.06] select-none sm:text-7xl"
          >
            Planes LlenApp
          </p>

          <div className="relative mx-auto mb-10 max-w-2xl text-center">
            <p className="text-xs font-semibold tracking-[0.08em] text-primary uppercase">Planes transparentes</p>
            <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight md:text-4xl">Dos planes claros según tu operación</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground md:text-base">
              Incluye instalación inicial, carga de tu catálogo y acompañamiento para dejar tu planta operando el mismo día.
            </p>
          </div>

          <div className="relative mx-auto grid max-w-5xl gap-6 lg:grid-cols-2">
            <div className="flex flex-col justify-between rounded-3xl border border-border/90 bg-background/75 p-7 backdrop-blur-sm">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-extrabold tracking-tight">Plan Básico</h3>
                  <Badge variant="secondary">Solo Planta</Badge>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Ideal para llenaderos con venta directa en mostrador, control de litros y caja ciega.
                </p>
                <div className="mt-5 flex flex-wrap items-baseline gap-2 border-y border-border/80 py-4">
                  <span className="font-display text-3xl font-extrabold tracking-tight tabular-nums">$15 – $20</span>
                  <span className="text-xs font-medium text-muted-foreground">/ mes · pago único de instalación</span>
                </div>
                <ul className="mt-5 space-y-3 text-sm">
                  {BASE_ITEMS.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-full bg-secondary text-primary">
                        <Check className="size-3" strokeWidth={2.5} aria-hidden />
                      </span>
                      <span className="leading-snug">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Button asChild variant="outline" className="mt-8 h-11 w-full rounded-full font-semibold">
                <a href="mailto:ventas@llenapp.com?subject=Demo%20Plan%20B%C3%A1sico%20LlenApp">
                  Solicitar Plan Básico
                </a>
              </Button>
            </div>

            <div className="relative flex flex-col justify-between rounded-3xl border-2 border-primary/80 bg-background/90 p-7 backdrop-blur-sm">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-extrabold tracking-tight">Plan Pro</h3>
                  <Badge variant="info">Planta + Delivery Web</Badge>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Para plantas que reparten a domicilio, prestan botellones y reciben pedidos desde el celular.
                </p>
                <div className="mt-5 flex flex-wrap items-baseline gap-2 border-y border-border/80 py-4">
                  <span className="font-display text-3xl font-extrabold tracking-tight tabular-nums">$35 – $45</span>
                  <span className="text-xs font-medium text-muted-foreground">/ mes · incluye portal y QR</span>
                </div>
                <ul className="mt-5 space-y-3 text-sm">
                  {PRO_ITEMS.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                        <Check className="size-3" strokeWidth={2.5} aria-hidden />
                      </span>
                      <span className="leading-snug">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Button asChild className="mt-8 h-11 w-full rounded-full bg-foreground font-bold text-background hover:bg-foreground/90">
                <a href="mailto:ventas@llenapp.com?subject=Activar%20Plan%20Pro%20LlenApp">
                  Activar Plan Pro <ArrowRight className="size-4" aria-hidden />
                </a>
              </Button>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="mt-24 scroll-mt-24">
          <div className="mb-8 max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.08em] text-primary uppercase">Preguntas frecuentes</p>
            <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight md:text-3xl">Dudas comunes antes de arrancar</h2>
          </div>
          <div className="grid items-start gap-3 md:grid-cols-2">
            {FAQS.map((item, idx) => {
              const open = openFaq === idx
              return (
                <div key={item.q} className="rounded-2xl border border-border/80 bg-card">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(open ? null : idx)}
                    aria-expanded={open}
                    className="flex w-full items-center justify-between gap-3 p-5 text-left"
                  >
                    <span className="font-display text-sm font-extrabold tracking-tight sm:text-base">{item.q}</span>
                    <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden />
                  </button>
                  {open && <p className="border-t border-border/70 px-5 py-4 text-sm leading-relaxed text-muted-foreground">{item.a}</p>}
                </div>
              )
            })}
          </div>
        </section>

        {/* Security & Demo CTA */}
        <section className="mt-20 rounded-3xl border border-border/80 bg-card p-6 sm:p-8 md:flex md:items-center md:justify-between md:gap-6">
          <div className="flex items-start gap-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary">
              <ShieldCheck className="size-5" strokeWidth={1.75} aria-hidden />
            </span>
            <div>
              <h2 className="text-base font-extrabold tracking-tight sm:text-lg">Tus números y respaldos bajo llave</h2>
              <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">
                Cada planta opera en su espacio aislado con seguridad de base de datos, auditoría inmutable y respaldo diario cifrado.
              </p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2.5 shrink-0 md:mt-0">
            <Button asChild variant="outline" className="h-11 rounded-full px-5 font-semibold">
              <a href="mailto:ventas@llenapp.com?subject=Solicitar%20Demo%20LlenApp">
                <MessageCircle className="size-4" aria-hidden /> Pedir demo
              </a>
            </Button>
            <Button asChild className="h-11 rounded-full px-6 font-bold">
              <Link to="/login">Entrar al panel</Link>
            </Button>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/80 bg-card/70 py-8">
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
              <a href="#faq" className="transition-colors hover:text-foreground">Preguntas</a>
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
