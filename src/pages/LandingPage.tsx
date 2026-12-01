import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import {
  ArrowRight,
  Check,
  ChevronDown,
  DollarSign,
  Droplets,
  FlaskConical,
  MessageCircle,
  Receipt,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Truck,
  Vault,
} from 'lucide-react'
import { LlenappWordmark } from '@/components/Logo'
import { InstallAppButton } from '@/components/InstallAppButton'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatRate, formatVes } from '@/lib/format'
import { cn } from '@/lib/utils'

const BASE_ITEMS = [
  'Punto de venta rápido con PIN por vendedor y modo offline',
  'Tasa BCV automática y cobros mixtos ($ / Bs / USDT)',
  'Inventario físico de tanques crudos, filtrados y hielo',
  'Turnos de caja con cierre a ciegas y revisión de Pago móvil',
  'Notas de entrega numeradas con verificación QR (no fiscal)',
  'Reportes Excel/CSV por día, producto, vendedor y auditoría',
]

const PRO_ITEMS = [
  'Todo lo incluido en el Plan Básico',
  'Portal web propio (llenapp.com/tu-planta) + afiche y etiquetas QR',
  'Recepción y validación de comprobantes de Pago móvil y USDT',
  'Tablero Kanban de despacho, manifiesto y app móvil del chofer',
  'CRM de clientes, control de botellones prestados y recompra WhatsApp',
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
    a: 'El sistema sincroniza la tasa oficial BCV automáticamente todos los días y también permite fijar una tasa manual si lo necesitas. Cada venta congela la tasa exacta con la que se cobró.',
  },
  {
    q: '¿Cómo piden mis clientes a domicilio?',
    a: 'Cada planta en Plan Pro recibe su propio enlace (llenapp.com/tu-planta) con afiche QR imprimible. El cliente elige productos, zona, turno y sube su referencia de Pago móvil o USDT sin descargar nada ni crear contraseñas.',
  },
]

const CURRENT_YEAR = new Date().getFullYear()

function LiquidTubeMini({ label, pct, liters }: { label: string; pct: number; liters: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border/80 bg-background/70 p-3.5">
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
  const [bcvRate, setBcvRate] = useState<number>(926.3592)

  useEffect(() => {
    document.title = 'LlenApp · ERP para plantas de agua'
    let active = true
    fetch('https://ve.dolarapi.com/v1/dolares/oficial')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const val = Number(d?.promedio)
        if (active && Number.isFinite(val) && val > 1) setBcvRate(val)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])

  return (
    <div className="relative min-h-svh overflow-x-clip bg-background text-foreground">
      {/* Atmospheric top glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-48 left-1/2 h-[540px] w-[960px] -translate-x-1/2 rounded-full bg-primary/18 blur-[140px]"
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
            <a href="https://wa.me/584127558246?text=Hola%2C%20quiero%20informaci%C3%B3n%20sobre%20LlenApp%20para%20mi%20planta." target="_blank" rel="noopener noreferrer" className="rounded-full px-3.5 py-1.5 transition-colors hover:text-foreground">Contacto</a>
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

      <main className="relative mx-auto max-w-6xl px-5 pt-12 pb-16 md:px-8 md:pt-18 md:pb-24">
        {/* Centered Editorial Hero + Interactive Studio Showcase */}
        <section className="mx-auto max-w-4xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-primary/35 bg-primary/10 px-4 py-1 text-xs font-semibold text-primary">
            <span className="size-1.5 rounded-full bg-primary" aria-hidden />
            ERP especializado para plantas purificadoras y embotelladoras
          </span>
          <h1 className="mt-6 font-display text-4xl leading-[1.04] font-extrabold tracking-tight sm:text-5xl md:text-6xl">
            Controla cada litro, cada botellón y cada bolívar de tu planta.
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground md:text-lg">
            Instálalo en la PC del llenadero y en tu teléfono. Sigue vendiendo incluso cuando falla el internet, calcula con tasa BCV y recibe pedidos a domicilio sin contraseñas.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Button asChild size="lg" className="h-12 rounded-full px-7 font-bold">
              <a href="#planes">
                Ver planes <ArrowRight className="size-4" aria-hidden />
              </a>
            </Button>
            <InstallAppButton variant="outline" size="lg" label="Instalar en este equipo" className="h-12 rounded-full px-6" />
            <Button asChild variant="ghost" size="lg" className="h-12 rounded-full px-5">
              <Link to="/login">Ya tengo cuenta</Link>
            </Button>
          </div>
        </section>

        {/* Studio App Window Showcase */}
        <section className="mt-12 overflow-hidden rounded-[28px] border border-border/90 bg-card/95">
          {/* App Chrome Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 bg-background/50 px-5 py-3.5">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5" aria-hidden>
                <span className="size-2.5 rounded-full bg-border" />
                <span className="size-2.5 rounded-full bg-border" />
                <span className="size-2.5 rounded-full bg-border" />
              </div>
              <span className="font-mono text-xs text-muted-foreground">llenapp.com · Planta Central (Demo interactiva)</span>
            </div>

            <div className="inline-flex rounded-full border border-border bg-card p-1 text-xs font-semibold">
              {(
                [
                  ['planta', 'Panel y Tanques'],
                  ['pos', 'Punto de Venta'],
                  ['portal', 'Portal /tu-planta'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPreviewTab(key)}
                  className={cn(
                    'rounded-full px-3.5 py-1 transition-colors',
                    previewTab === key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Showcase Body */}
          <div className="p-5 sm:p-7">
            {previewTab === 'planta' && (
              <div className="grid gap-4 lg:grid-cols-12">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:col-span-12">
                  <div className="rounded-2xl border border-primary/40 bg-primary/10 p-4">
                    <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Vendido hoy</p>
                    <p className="mt-1 font-display text-2xl font-extrabold tabular-nums">$342,50</p>
                    <p className="mt-0.5 font-mono text-[11px] text-muted-foreground tabular-nums">184 recargas · 19L</p>
                  </div>
                  <div className="rounded-2xl border border-border/80 bg-background/70 p-4">
                    <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Pedidos hoy</p>
                    <p className="mt-1 font-display text-2xl font-extrabold tabular-nums">26</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">22 entregados · 4 en ruta</p>
                  </div>
                  <div className="rounded-2xl border border-border/80 bg-background/70 p-4">
                    <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Tasa BCV</p>
                    <p className="mt-1 font-display text-2xl font-extrabold tabular-nums">{formatRate(bcvRate)}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">Oficial al día</p>
                  </div>
                  <div className="rounded-2xl border border-border/80 bg-background/70 p-4">
                    <p className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">Calidad TDS</p>
                    <p className="mt-1 font-display text-2xl font-extrabold tabular-nums">18 ppm</p>
                    <p className="mt-0.5 text-[11px] text-success">Dentro de norma</p>
                  </div>
                </div>

                <div className="rounded-2xl border border-border/80 bg-background/70 p-4 lg:col-span-5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-muted-foreground uppercase">Ventas últimos 7 días</span>
                    <span className="font-mono font-bold text-primary tabular-nums">$2.180,00</span>
                  </div>
                  <div className="mt-4 flex h-24 items-end gap-2">
                    {[42, 58, 50, 74, 68, 92, 84].map((h, i) => (
                      <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                        <div className="w-full rounded-t-md bg-primary" style={{ height: `${h}%` }} />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:col-span-7">
                  <LiquidTubeMini label="Agua filtrada" pct={84} liters="4.200 L / 5.000 L" />
                  <LiquidTubeMini label="Agua cruda" pct={62} liters="6.200 L / 10.000 L" />
                </div>
              </div>
            )}

            {previewTab === 'pos' && (
              <div className="grid gap-4 lg:grid-cols-[1.3fr_0.9fr]">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {[
                    { name: 'Recarga 19L', key: 'F1', price: '$1,50', qty: 3 },
                    { name: 'Botellón nuevo', key: 'F2', price: '$12,00', qty: 0 },
                    { name: 'Bolsa de Hielo 5kg', key: 'F3', price: '$2,00', qty: 2 },
                    { name: 'Botellón 10L', key: 'F4', price: '$1,00', qty: 0 },
                    { name: 'Tapa + Precinto', key: 'F5', price: '$0,25', qty: 0 },
                    { name: 'Sifón 5L', key: 'F6', price: '$0,80', qty: 0 },
                  ].map((item) => (
                    <div
                      key={item.key}
                      className={cn(
                        'relative flex h-24 flex-col justify-between rounded-2xl border p-3.5',
                        item.qty > 0 ? 'border-primary bg-primary/10' : 'border-border/80 bg-background/70',
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold">{item.name}</span>
                        <span className="rounded border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">{item.key}</span>
                      </div>
                      <p className="font-display text-lg font-extrabold tabular-nums">{item.price}</p>
                      {item.qty > 0 && (
                        <span className="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full bg-primary font-mono text-xs font-bold text-primary-foreground">
                          {item.qty}
                        </span>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex flex-col justify-between rounded-2xl border border-border/80 bg-background/70 p-4">
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between border-b border-border/60 pb-2">
                      <span>3× Recarga 19L</span>
                      <span className="font-mono font-semibold">$4,50</span>
                    </div>
                    <div className="flex justify-between border-b border-border/60 pb-2">
                      <span>2× Bolsa de Hielo 5kg</span>
                      <span className="font-mono font-semibold">$4,00</span>
                    </div>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-border/80 pt-3">
                    <div>
                      <p className="text-[11px] text-muted-foreground uppercase">Total (BCV {formatRate(bcvRate)})</p>
                      <p className="font-display text-2xl font-extrabold tabular-nums">$8,50 · {formatVes(8.5 * bcvRate)}</p>
                    </div>
                    <span className="rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground">
                      Cobrar ↵
                    </span>
                  </div>
                </div>
              </div>
            )}

            {previewTab === 'portal' && (
              <div className="grid gap-4 md:grid-cols-3">
                <div className="rounded-2xl border border-border/80 bg-background/70 p-4">
                  <p className="text-[11px] font-semibold text-primary uppercase">1. El cliente entra sin clave</p>
                  <p className="mt-1 font-mono text-sm font-bold">llenapp.com/planta-central</p>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    Escanea el QR de tu botellón o abre tu enlace de WhatsApp y ve tus precios en $ y Bs al instante.
                  </p>
                </div>
                <div className="rounded-2xl border border-border/80 bg-background/70 p-4">
                  <p className="text-[11px] font-semibold text-primary uppercase">2. Elige zona, turno y paga</p>
                  <p className="mt-1 font-display text-base font-extrabold">Naguanagua · Turno Tarde</p>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    Selecciona Pago móvil, Efectivo $/Bs o USDT, adjunta la referencia y recibe enlace de rastreo.
                  </p>
                </div>
                <div className="rounded-2xl border border-border/80 bg-background/70 p-4">
                  <p className="text-[11px] font-semibold text-primary uppercase">3. Reparto y botellones</p>
                  <p className="mt-1 font-display text-base font-extrabold">En ruta · QR #000142</p>
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    Tu motorizado confirma la entrega en el celular, cobra el saldo y registra los envases devueltos.
                  </p>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Asymmetrical Bento Puzzle Features */}
        <section id="funciones" className="mt-24 scroll-mt-24">
          <div className="mb-10 max-w-2xl">
            <p className="text-xs font-semibold tracking-[0.08em] text-primary uppercase">Operación completa</p>
            <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight md:text-4xl">Hecho para cómo opera una planta real</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground md:text-base">
              Desde el camión cisterna que descarga agua cruda hasta el motorizado que cobra en la puerta del cliente y recoge los botellones vacíos.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-6">
            {/* Wide card 1 */}
            <article className="flex flex-col justify-between rounded-3xl border border-border/80 bg-card p-6 md:col-span-4">
              <div className="flex items-start justify-between gap-4">
                <span className="inline-flex size-11 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary">
                  <Receipt className="size-5" strokeWidth={1.75} aria-hidden />
                </span>
                <span className="rounded-full border border-border bg-background/70 px-3 py-1 font-mono text-[11px] font-semibold text-muted-foreground">
                  &lt; 15 seg por venta
                </span>
              </div>
              <div className="mt-6">
                <h3 className="font-display text-xl font-extrabold tracking-tight">Punto de venta con PIN y modo offline</h3>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
                  Atajos de teclado F1–F9, desbloqueo en 1 segundo con PIN de 4 dígitos por vendedor, cola automática si se cae el internet y nota digital numerada con código QR.
                </p>
              </div>
            </article>

            {/* Square card 2 */}
            <article className="flex flex-col justify-between rounded-3xl border border-border/80 bg-card p-6 md:col-span-2">
              <span className="inline-flex size-11 items-center justify-center rounded-2xl border border-border bg-secondary text-primary">
                <DollarSign className="size-5" strokeWidth={1.75} aria-hidden />
              </span>
              <div className="mt-6">
                <h3 className="font-display text-lg font-extrabold tracking-tight">USD + Tasa BCV real</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Sincronización BCV diaria, cobros mixtos (Punto, Pago móvil, Efectivo $/Bs, USDT) y vuelto combinado.
                </p>
              </div>
            </article>

            {/* Square card 3 */}
            <article className="flex flex-col justify-between rounded-3xl border border-border/80 bg-card p-6 md:col-span-2">
              <span className="inline-flex size-11 items-center justify-center rounded-2xl border border-border bg-secondary text-primary">
                <Droplets className="size-5" strokeWidth={1.75} aria-hidden />
              </span>
              <div className="mt-6">
                <h3 className="font-display text-lg font-extrabold tracking-tight">Tanques, cisterna y hielo</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Control físico de agua cruda y filtrada, traspasos, producción de hielo y descuento automático por recarga.
                </p>
              </div>
            </article>

            {/* Wide card 4 */}
            <article className="flex flex-col justify-between rounded-3xl border border-primary/35 bg-card p-6 md:col-span-4">
              <div className="flex items-start justify-between gap-4">
                <span className="inline-flex size-11 items-center justify-center rounded-2xl border border-primary/30 bg-primary/10 text-primary">
                  <Smartphone className="size-5" strokeWidth={1.75} aria-hidden />
                </span>
                <span className="rounded-full border border-primary/30 bg-primary/10 px-3 py-1 font-mono text-[11px] font-semibold text-primary">
                  llenapp.com/tu-planta
                </span>
              </div>
              <div className="mt-6">
                <h3 className="font-display text-xl font-extrabold tracking-tight">Portal propio de pedidos + Despacho y Repartidores</h3>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
                  Tus clientes piden desde el celular sin contraseñas, suben su comprobante de Pago móvil, y tú asignas choferes en el tablero Kanban con control de botellones prestados y recompra por WhatsApp.
                </p>
              </div>
            </article>

            {/* Bottom 3 symmetrical cards */}
            <article className="rounded-3xl border border-border/80 bg-card p-6 md:col-span-2">
              <span className="inline-flex size-10 items-center justify-center rounded-xl border border-border bg-secondary text-primary">
                <Vault className="size-5" strokeWidth={1.75} aria-hidden />
              </span>
              <h3 className="mt-4 font-display text-base font-extrabold tracking-tight">Cierre de caja a ciegas</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                Apertura de fondo, gastos del día, arqueo ciego por divisa y conciliación de Pago móvil.
              </p>
            </article>

            <article className="rounded-3xl border border-border/80 bg-card p-6 md:col-span-2">
              <span className="inline-flex size-10 items-center justify-center rounded-xl border border-border bg-secondary text-primary">
                <FlaskConical className="size-5" strokeWidth={1.75} aria-hidden />
              </span>
              <h3 className="mt-4 font-display text-base font-extrabold tracking-tight">Calidad sanitaria (TDS · pH · Cl)</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                Bitácora inmutable de mediciones y alertas de mantenimiento de filtros y membranas.
              </p>
            </article>

            <article className="rounded-3xl border border-border/80 bg-card p-6 md:col-span-2">
              <span className="inline-flex size-10 items-center justify-center rounded-xl border border-border bg-secondary text-primary">
                <Truck className="size-5" strokeWidth={1.75} aria-hidden />
              </span>
              <h3 className="mt-4 font-display text-base font-extrabold tracking-tight">Manifiesto y app de chofer</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                Hoja de carga imprimible y vista móvil dedicada para que el repartidor cobre y cierre su ruta.
              </p>
            </article>
          </div>
        </section>

        {/* Plans (Forma AI-inspired dark glow + translucent cards + pill CTAs + Launch 50% installation) */}
        <section id="planes" className="relative mt-24 scroll-mt-24 overflow-hidden rounded-[32px] border border-border/80 bg-card/60 px-5 py-12 sm:px-10 sm:py-16">
          <div
            aria-hidden
            className="pointer-events-none absolute -top-20 left-1/2 h-80 w-[640px] -translate-x-1/2 rounded-full bg-primary/22 blur-[115px]"
          />
          <p
            aria-hidden
            className="pointer-events-none mb-2 text-center font-display text-5xl font-extrabold tracking-tight text-foreground/[0.06] select-none sm:text-7xl"
          >
            Planes LlenApp
          </p>

          <div className="relative mx-auto mb-10 max-w-2xl text-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-3.5 py-1 text-xs font-semibold text-primary">
              <Sparkles className="size-3.5" aria-hidden /> Lanzamiento: 50% de descuento en instalación única
            </span>
            <h2 className="mt-3 text-2xl font-extrabold tracking-tight md:text-4xl">Dos planes claros según tu operación</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground md:text-base">
              Dejamos tu planta configurada el mismo día con tu catálogo, tanques, tasa BCV y capacitación al equipo.
            </p>
          </div>

          <div className="relative mx-auto grid max-w-5xl gap-6 lg:grid-cols-2">
            {/* Plan Básico */}
            <div className="flex flex-col justify-between rounded-3xl border border-border/90 bg-background/80 p-7 backdrop-blur-sm">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-display text-xl font-extrabold tracking-tight">Plan Básico</h3>
                  <Badge variant="secondary">Solo Mostrador</Badge>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Ideal para llenaderos con venta directa en planta, control físico de agua y cierre de caja ciego.
                </p>
                <div className="mt-5 border-y border-border/80 py-4">
                  <div className="flex items-baseline gap-2">
                    <span className="font-display text-4xl font-extrabold tracking-tight tabular-nums">$15</span>
                    <span className="text-sm font-medium text-muted-foreground">/ mes</span>
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Instalación única: <span className="line-through opacity-70">$100</span>{' '}
                    <span className="font-mono font-bold text-foreground">$50</span>{' '}
                    <span className="text-primary">(precio de lanzamiento)</span>
                  </p>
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
                <a href="https://wa.me/584127558246?text=Hola%2C%20quiero%20solicitar%20una%20demo%20del%20Plan%20B%C3%A1sico%20(%2415%2Fmes)%20de%20LlenApp." target="_blank" rel="noopener noreferrer">
                  Solicitar Plan Básico
                </a>
              </Button>
            </div>

            {/* Plan Pro */}
            <div className="relative flex flex-col justify-between rounded-3xl border-2 border-primary/85 bg-background/95 p-7 backdrop-blur-sm">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-xl font-extrabold tracking-tight">Plan Pro</h3>
                    <span className="rounded-full bg-primary/15 px-2.5 py-0.5 text-[11px] font-bold text-primary">Recomendado</span>
                  </div>
                  <Badge variant="info">Planta + Delivery Web</Badge>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  Para plantas que reparten a domicilio, prestan botellones, reciben pedidos web y controlan calidad.
                </p>
                <div className="mt-5 border-y border-border/80 py-4">
                  <div className="flex items-baseline gap-2">
                    <span className="font-display text-4xl font-extrabold tracking-tight tabular-nums">$29</span>
                    <span className="text-sm font-medium text-muted-foreground">/ mes</span>
                  </div>
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    Instalación única + portal QR: <span className="line-through opacity-70">$100</span>{' '}
                    <span className="font-mono font-bold text-foreground">$50</span>{' '}
                    <span className="text-primary">(precio de lanzamiento)</span>
                  </p>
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
                <a href="https://wa.me/584127558246?text=Hola%2C%20quiero%20activar%20el%20Plan%20Pro%20(%2429%2Fmes)%20de%20LlenApp." target="_blank" rel="noopener noreferrer">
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
              <a href="https://wa.me/584127558246?text=Hola%2C%20quiero%20pedir%20una%20demo%20de%20LlenApp%20para%20mi%20planta." target="_blank" rel="noopener noreferrer">
                <MessageCircle className="size-4" aria-hidden /> Pedir demo por WhatsApp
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
              <a href="https://wa.me/584127558246" target="_blank" rel="noopener noreferrer" className="transition-colors hover:text-foreground">WhatsApp 0412-7558246</a>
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
