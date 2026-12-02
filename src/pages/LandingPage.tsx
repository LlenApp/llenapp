import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router'
import { ArrowRight, Check, ChevronDown, MessageCircle, ShieldCheck } from 'lucide-react'
import { LlenappWordmark } from '@/components/Logo'
import { InstallAppButton } from '@/components/InstallAppButton'
import { formatRate } from '@/lib/format'
import { cn } from '@/lib/utils'

const WHATSAPP = 'https://wa.me/584127558246'
const wa = (text: string) => `${WHATSAPP}?text=${encodeURIComponent(text)}`

const BASE_ITEMS = [
  'Punto de venta rápido con PIN por vendedor y modo sin internet',
  'Tasa BCV automática y cobros mixtos ($ / Bs / USDT)',
  'Vuelto en Bs redondeado y registrado en el turno',
  'Inventario de tanques crudos, filtrados y hielo',
  'Turnos de caja con cierre ciego y unidades vendidas',
  'Notas de entrega con QR (no fiscal) y reportes Excel',
]

const PRO_ITEMS = [
  'Todo lo incluido en el Plan Básico',
  'Portal web propio (llenapp.com/tu-planta) con afiche QR',
  'Recepción y verificación de Pago móvil y USDT',
  'Despacho por chofer, manifiesto y app del repartidor',
  'Clientes, botellones prestados y recompra por WhatsApp',
  'Bitácora sanitaria (TDS, pH, cloro) y mantenimiento',
]

const FAQS = [
  {
    q: '¿Funciona si se va el internet en el llenadero?',
    a: 'Sí. El punto de venta guarda productos, precios y tasa del día en el equipo. Sin internet sigues vendiendo y las ventas se envían solas apenas vuelve la conexión.',
  },
  {
    q: '¿LlenApp emite facturas fiscales del SENIAT?',
    a: 'No. LlenApp es un sistema administrativo y operativo NO FISCAL. Emite notas de entrega internas numeradas con QR de verificación y la leyenda "Documento no fiscal".',
  },
  {
    q: '¿Cómo se actualiza la tasa del BCV?',
    a: 'Se sincroniza sola todos los días y también puedes fijar una tasa manual. Cada venta guarda la tasa exacta con la que se cobró.',
  },
  {
    q: '¿Cómo piden mis clientes a domicilio?',
    a: 'Con el Plan Pro tu planta recibe su enlace (llenapp.com/tu-planta) y un afiche QR. El cliente elige, deja su dirección y reporta su pago móvil sin crear contraseñas.',
  },
]

type Spot = { x: string; y: string; label: string; side?: 'left' | 'right' }
type Module = {
  key: string
  tab: string
  kicker: string
  title: string
  desc: string
  points: string[]
  img: string
  alt: string
  phone?: boolean
  spots: Spot[]
}

/** Real screenshots of the demo plant (Agua Cristalina). */
const MODULES: Module[] = [
  {
    key: 'pos',
    tab: 'Punto de venta',
    kicker: 'PUNTO DE VENTA',
    title: 'Vende un botellón en dos toques.',
    desc: 'Atajos F1–F9, precios en $ y Bs con la tasa del día y existencias a la vista. El carrito siempre a la derecha.',
    points: ['Cinco formas de pago en una misma venta', 'Nota de entrega con QR', 'Sigue vendiendo aunque se caiga el internet'],
    img: '/landing/pos.jpg',
    alt: 'Punto de venta con tres recargas de 19 L, una de 12 L y dos tapas en el carrito',
    spots: [
      { x: '10%', y: '15%', label: '3 recargas de 19 L' },
      { x: '87%', y: '94%', label: 'Cobrar $4,10', side: 'left' },
    ],
  },
  {
    key: 'cobro',
    tab: 'Cobro y vuelto',
    kicker: 'COBRO',
    title: 'El vuelto en Bs, redondeado y registrado.',
    desc: 'Si corresponden Bs 178,45, entregas Bs 180 con un toque. La diferencia queda anotada en el turno para que la caja cuadre.',
    points: ['Pago móvil, punto, efectivo $ y Bs, USDT', 'Vuelto mixto en dólares y bolívares', 'Nada se pierde en el cierre'],
    img: '/landing/cobro.jpg',
    alt: 'Cobro con el vuelto redondeado a Bs 180',
    spots: [
      { x: '87%', y: '53%', label: 'Redondear a Bs 180', side: 'left' },
      { x: '85%', y: '95%', label: 'Confirmar venta', side: 'left' },
    ],
  },
  {
    key: 'caja',
    tab: 'Caja',
    kicker: 'CAJA POR TURNOS',
    title: 'Cierra la caja sabiendo cuántos botellones salieron.',
    desc: 'Apertura, gastos, retiros y cierre ciego por forma de pago, con las unidades vendidas en la misma pantalla.',
    points: ['Diferencias por forma de pago', 'Unidades vendidas por producto', 'Historial de turnos para Excel'],
    img: '/landing/caja.jpg',
    alt: 'Caja principal con turno abierto y las unidades vendidas',
    spots: [
      { x: '29%', y: '30%', label: 'Vendido en este turno' },
      { x: '92%', y: '60%', label: 'Turnos que cuadraron', side: 'left' },
    ],
  },
  {
    key: 'despacho',
    tab: 'Despacho',
    kicker: 'DESPACHO',
    title: 'Asigna pedidos a tus choferes con un toque.',
    desc: 'Arrastra un pedido hasta el chofer o toca su nombre. Despacha todos los pedidos de una ruta a la vez.',
    points: ['Vista por estado o por chofer', 'Aviso al cliente por WhatsApp', 'Manifiesto imprimible por turno'],
    img: '/landing/despacho.jpg',
    alt: 'Despacho con los pedidos asignados al chofer Luis Pérez',
    spots: [
      { x: '70%', y: '29%', label: 'Luis · 3 por entregar', side: 'left' },
      { x: '68%', y: '49%', label: 'Pasar a otro chofer' },
    ],
  },
  {
    key: 'portal',
    tab: 'Pedidos web',
    kicker: 'PORTAL DE PEDIDOS',
    title: 'Tus clientes piden desde su celular.',
    desc: 'Cada planta tiene su enlace propio. El cliente elige, deja su dirección y paga al recibir o por pago móvil.',
    points: ['Sin registro ni contraseñas', 'Pago móvil reportado con su referencia', 'Seguimiento del pedido por enlace'],
    img: '/landing/portal.jpg',
    alt: 'Portal de pedidos de Agua Cristalina en un celular',
    phone: true,
    spots: [
      { x: '77%', y: '51%', label: 'Agregar', side: 'left' },
      { x: '70%', y: '93%', label: 'Hacer pedido', side: 'left' },
    ],
  },
]

/** 'on' once the element has been on screen: starts the [data-reveal] animations. */
function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [state, setState] = useState<'off' | 'on'>('off')
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') {
      setState('on')
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setState('on')
          io.disconnect()
        }
      },
      { threshold: 0.25 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return [ref, state] as const
}

const ROTATE_MS = 6500
const CURRENT_YEAR = new Date().getFullYear()

/** The official [ll] tubes, filling up when they come into view. Same geometry as LlenappWordmark. */
function FillingTubes({ className }: { className?: string }) {
  const id = useId()
  return (
    <svg viewBox="0.7 0.7 25.6 30.6" fill="none" aria-hidden className={className}>
      <defs>
        <clipPath id={`${id}-l`}>
          <rect x="2" y="2" width="9.5" height="28" rx="4.75" />
        </clipPath>
        <clipPath id={`${id}-r`}>
          <rect x="15.5" y="2" width="9.5" height="28" rx="4.75" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}-l)`}>
        <rect x="0" y="8.8" width="14" height="22" fill="#2F7DFF" className="lp-fill" style={{ '--lp-from': '22px' } as CSSProperties} />
      </g>
      <rect x="2" y="2" width="9.5" height="28" rx="4.75" stroke="currentColor" strokeWidth="2.6" />
      <g clipPath={`url(#${id}-r)`}>
        <rect x="14" y="18.2" width="14" height="13" fill="#2F7DFF" className="lp-fill" style={{ '--lp-from': '13px', animationDelay: '.4s' } as CSSProperties} />
      </g>
      <rect x="15.5" y="2" width="9.5" height="28" rx="4.75" stroke="currentColor" strokeWidth="2.6" />
    </svg>
  )
}

function BrowserFrame({ url, children, className }: { url: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('rounded-[18px] bg-gradient-to-b from-[#6DA4FF]/60 via-border/70 to-border/20 p-px', className)}>
      <div className="overflow-hidden rounded-[17px] bg-[#14161A]">
        <div className="flex h-9 items-center gap-2 border-b border-[#22252B] px-3.5">
          <span className="size-2.5 rounded-full bg-[#2B2F37]" />
          <span className="size-2.5 rounded-full bg-[#2B2F37]" />
          <span className="size-2.5 rounded-full bg-[#2B2F37]" />
          <span className="ml-3 hidden h-[22px] max-w-sm flex-1 items-center rounded-md bg-[#1B1E24] px-2.5 font-mono text-[11px] text-muted-foreground sm:inline-flex">
            {url}
          </span>
        </div>
        {children}
      </div>
    </div>
  )
}

function Hotspot({ spot, delay }: { spot: Spot; delay: number }) {
  return (
    <span className="absolute size-0" style={{ left: spot.x, top: spot.y }}>
      <span aria-hidden className="lp-ring absolute -top-[22px] -left-[22px] size-11 rounded-full border-2 border-[#6DA4FF]" style={{ animationDelay: `${delay}s` }} />
      <span aria-hidden className="absolute -top-1.5 -left-1.5 size-3 rounded-full bg-primary shadow-[0_0_0_4px_rgba(47,125,255,0.25)]" />
      <span
        className={cn(
          'absolute top-3.5 rounded-lg bg-[#F5F3EC] px-2.5 py-1.5 text-xs font-bold whitespace-nowrap text-[#14161A] shadow-[0_8px_18px_rgba(0,0,0,0.4)]',
          spot.side === 'left' ? 'right-3' : 'left-3',
        )}
      >
        {spot.label}
      </span>
    </span>
  )
}

function ModuleShowcase() {
  const [active, setActive] = useState(0)
  const [cycle, setCycle] = useState(0)
  const timer = useRef<number | undefined>(undefined)

  const restart = useCallback(() => {
    window.clearInterval(timer.current)
    timer.current = window.setInterval(() => {
      setActive((a) => (a + 1) % MODULES.length)
      setCycle((c) => c + 1)
    }, ROTATE_MS)
  }, [])

  useEffect(() => {
    restart()
    return () => window.clearInterval(timer.current)
  }, [restart])

  const m = MODULES[active]

  return (
    <section id="modulos" className="mx-auto mt-32 max-w-6xl scroll-mt-24 px-5 md:px-8">
      <p className="text-center font-mono text-xs tracking-[0.12em] text-[#6DA4FF]">EL SISTEMA, POR DENTRO</p>
      <h2 className="mx-auto mt-3 max-w-3xl text-center font-display text-4xl leading-[1.02] font-extrabold tracking-[-0.035em] md:text-5xl">
        Cada parte de la planta, con su pantalla.
      </h2>

      <div role="tablist" aria-label="Módulos" className="mt-9 mb-8 flex flex-wrap justify-center gap-2">
        {MODULES.map((mod, i) => (
          <button
            key={mod.key}
            type="button"
            role="tab"
            aria-selected={i === active}
            onClick={() => {
              setActive(i)
              setCycle((c) => c + 1)
              restart()
            }}
            className={cn(
              'relative h-11 overflow-hidden rounded-xl border px-5 text-sm font-semibold transition-colors',
              i === active ? 'border-primary bg-[#1C2A45] text-foreground' : 'border-[#2B2F37] bg-[#14161A] text-muted-foreground hover:text-foreground',
            )}
          >
            {mod.tab}
            {i === active && <span key={cycle} aria-hidden className="lp-progress absolute bottom-0 left-0 h-0.5 bg-primary" />}
          </button>
        ))}
      </div>

      <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div key={`t-${m.key}`} className="lp-rise">
          <p className="font-mono text-xs tracking-[0.1em] text-[#6DA4FF]">{m.kicker}</p>
          <h3 className="mt-2.5 font-display text-3xl leading-[1.05] font-extrabold tracking-[-0.03em] md:text-[34px]">{m.title}</h3>
          <p className="mt-3.5 text-base leading-relaxed text-muted-foreground">{m.desc}</p>
          <ul className="mt-5 space-y-2.5">
            {m.points.map((p) => (
              <li key={p} className="flex gap-2.5 text-[15px]">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-[#1C2A45] text-[#6DA4FF]">
                  <Check className="size-3" strokeWidth={3} aria-hidden />
                </span>
                {p}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative">
          <div aria-hidden className="absolute inset-[8%] rounded-full bg-primary/30 blur-3xl" />
          {m.phone ? (
            <div key={`i-${m.key}`} className="lp-rise relative mx-auto w-[260px] rounded-[34px] border border-[#2B2F37] bg-[#1B1E24] p-2 shadow-[0_30px_70px_rgba(0,0,0,0.55)]">
              <div className="relative overflow-hidden rounded-[26px]">
                <img src={m.img} alt={m.alt} className="block h-auto w-full" loading="lazy" />
                {m.spots.map((s, i) => <Hotspot key={s.label} spot={s} delay={i * 0.6} />)}
              </div>
            </div>
          ) : (
            <BrowserFrame url="llenapp.com · Agua Cristalina (demo)" className="relative shadow-[0_30px_70px_rgba(0,0,0,0.5)]">
              <div key={`i-${m.key}`} className="lp-rise relative">
                <img src={m.img} alt={m.alt} className="block h-auto w-full" loading="lazy" />
                {m.spots.map((s, i) => <Hotspot key={s.label} spot={s} delay={i * 0.6} />)}
              </div>
            </BrowserFrame>
          )}
        </div>
      </div>
    </section>
  )
}

function Tank({ label, liters, pct, delay }: { label: string; liters: string; pct: number; delay: number }) {
  return (
    <div className="text-center">
      <div className="relative mx-auto h-48 w-[74px] overflow-hidden rounded-full border-[3px] border-foreground">
        <div className="lp-tank absolute inset-x-0 bottom-0 bg-gradient-to-b from-[#6DA4FF] to-primary" style={{ height: `${pct}%`, animationDelay: `${delay}s` }}>
          <div
            aria-hidden
            className="lp-wave absolute -top-1.5 left-0 h-3 w-[200%]"
            style={{ background: 'radial-gradient(circle at 10px -2px, transparent 8px, #6DA4FF 9px) 0 0 / 20px 12px repeat-x' }}
          />
        </div>
      </div>
      <p className="mt-3 font-bold">{label}</p>
      <p className="font-mono text-xs text-muted-foreground">{liters}</p>
    </div>
  )
}

const card = 'rounded-[22px] border border-[#2B2F37] bg-[#14161A] p-6 md:p-7'
const kicker = 'font-mono text-xs tracking-[0.1em] text-[#6DA4FF]'

export function LandingPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0)
  const [bcvRate, setBcvRate] = useState<number>(932.0864)
  const [bentoRef, bentoReveal] = useReveal<HTMLElement>()
  const [ctaRef, ctaReveal] = useReveal<HTMLElement>()

  useEffect(() => {
    document.title = 'LlenApp · El sistema que mueve tu planta de agua'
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
    // The landing is always dark: it is the brand's showroom.
    <div className="dark relative min-h-svh overflow-x-clip bg-[#0F1114] text-foreground">
      <header className="sticky top-0 z-30 border-b border-[#22252B] bg-[#0F1114]/90 backdrop-blur-md safe-top">
        <div className="mx-auto flex h-[68px] max-w-6xl items-center justify-between gap-4 px-5 md:px-8">
          <Link to="/" className="inline-flex shrink-0 items-center text-foreground" aria-label="LlenApp, inicio">
            <LlenappWordmark size="md" />
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-medium text-muted-foreground md:flex" aria-label="Secciones">
            <a href="#modulos" className="transition-colors hover:text-foreground">Módulos</a>
            <a href="#planta" className="transition-colors hover:text-foreground">Tu planta</a>
            <a href="#planes" className="transition-colors hover:text-foreground">Planes</a>
            <a href="#faq" className="transition-colors hover:text-foreground">Preguntas</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link to="/login" className="hidden h-10 items-center px-3 text-sm font-semibold text-foreground sm:inline-flex">
              Entrar
            </Link>
            <a
              href="/demo1"
              className="inline-flex h-10 items-center rounded-[10px] bg-primary px-4 text-sm font-bold text-[#0F1114] shadow-[inset_0_-2px_0_#1553D6] transition-transform hover:-translate-y-px"
            >
              Ver demo
            </a>
          </div>
        </div>
      </header>

      {/* HERO */}
      <section className="relative px-5 pt-20 md:px-8 md:pt-24">
        <div aria-hidden className="lp-glow pointer-events-none absolute top-[360px] left-1/2 h-[620px] w-[1100px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(47,125,255,0.42),rgba(47,125,255,0.1)_60%,transparent)] blur-2xl" />
        <div className="lp-rise relative mx-auto max-w-4xl text-center">
          <a
            href="#modulos"
            className="inline-flex h-[34px] items-center gap-2.5 rounded-full border border-[#2B2F37] bg-[#16191E] pr-3.5 pl-1.5 text-[13px] text-foreground transition-colors hover:border-primary/60"
          >
            <span className="rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-bold text-[#0F1114]">NUEVO</span>
            Vuelto en Bs redondeado y caja por producto
            <ArrowRight className="size-3.5" aria-hidden />
          </a>
          <h1 className="mt-7 font-display text-5xl leading-[0.98] font-extrabold tracking-[-0.04em] sm:text-6xl md:text-7xl">
            El sistema que mueve <br className="hidden sm:block" />
            tu planta de agua.
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-muted-foreground md:text-[19px]">
            Vende en dólares y bolívares, cuadra la caja en minutos y despacha pedidos a domicilio. Un solo sistema para el
            mostrador, la oficina y la calle, aunque se caiga el internet.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <a
              href="/demo1"
              className="inline-flex h-[54px] items-center gap-2 rounded-[14px] bg-primary px-7 text-base font-bold text-[#0F1114] shadow-[inset_0_-3px_0_#1553D6,0_10px_30px_rgba(47,125,255,0.35)] transition-transform hover:-translate-y-0.5"
            >
              Ver la demo en vivo <ArrowRight className="size-4" aria-hidden />
            </a>
            <a
              href={wa('Hola, quiero información sobre LlenApp para mi planta.')}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-[54px] items-center gap-2 rounded-[14px] border border-[#2B2F37] bg-[#16191E] px-7 text-base font-semibold transition-colors hover:border-[#6DA4FF]/60"
            >
              <MessageCircle className="size-4" aria-hidden /> Escríbenos por WhatsApp
            </a>
          </div>
        </div>

        <div className="lp-rise relative mx-auto mt-16 max-w-[1120px]" style={{ animationDelay: '.15s' }}>
          <BrowserFrame url="llenapp.com/panel · Agua Cristalina (demo)">
            <img
              src="/landing/panel.png"
              alt="Panel de LlenApp: vendido hoy, pedidos, tasa BCV, ventas de 7 días y tanques de agua"
              className="block h-auto w-full"
              fetchPriority="high"
            />
          </BrowserFrame>

          <div className="lp-float absolute -right-3 -bottom-12 hidden w-[200px] rounded-[30px] border border-[#2B2F37] bg-[#1B1E24] p-2 shadow-[0_30px_60px_rgba(0,0,0,0.55)] md:block lg:-right-8">
            <img src="/landing/portal.jpg" alt="Portal de pedidos en el celular del cliente" className="block h-auto w-full rounded-[22px]" />
          </div>

          <div className="lp-toast absolute top-[34%] -left-4 hidden w-[260px] rounded-[14px] border border-[#2B2F37] bg-[#1B1E24]/95 p-3.5 shadow-[0_20px_40px_rgba(0,0,0,0.5)] md:block lg:-left-8">
            <p className="text-xs font-bold text-success">● Venta registrada</p>
            <p className="mt-1.5 font-bold">Nota n.º 184 · $1,00</p>
            <p className="mt-0.5 font-mono text-xs text-muted-foreground">Vuelto Bs 70 · redondeo +Bs 2,09</p>
          </div>

          <div className="lp-float absolute -bottom-7 left-[28%] hidden rounded-full border border-[#2B2F37] bg-[#1B1E24] px-4 py-2.5 text-[13px] shadow-[0_16px_30px_rgba(0,0,0,0.45)] sm:block" style={{ animationDelay: '1s', animationDuration: '7s' }}>
            <b className="text-success">Turno cuadrado</b> <span className="text-muted-foreground">· 27 ventas · diferencia $0,00</span>
          </div>
        </div>
      </section>

      {/* CAPABILITIES */}
      <section className="mx-auto mt-28 max-w-5xl px-5 md:px-8">
        <p className="text-center text-sm text-muted-foreground">Hecho en Venezuela para plantas purificadoras y embotelladoras de agua</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          {['Tasa BCV automática', 'Pago móvil verificado', 'Ventas sin internet', 'Vuelto en $ y Bs', 'Choferes y rutas', 'Bitácora sanitaria'].map((c) => (
            <span key={c} className="inline-flex h-10 items-center gap-2 rounded-full border border-[#2B2F37] bg-[#14161A] px-4 text-sm font-medium">
              <span className="size-1.5 rounded-full bg-primary" aria-hidden /> {c}
            </span>
          ))}
        </div>
      </section>

      <ModuleShowcase />

      {/* BENTO */}
      <section id="planta" ref={bentoRef} data-reveal={bentoReveal} className="mx-auto mt-36 max-w-6xl scroll-mt-24 px-5 md:px-8">
        <h2 className="max-w-3xl font-display text-4xl leading-[1.02] font-extrabold tracking-[-0.035em] md:text-5xl">
          Pensado para la realidad de una planta en Venezuela.
        </h2>
        <div className="mt-9 grid gap-3.5 md:grid-cols-3">
          <article className={cn(card, 'flex flex-col justify-between md:row-span-2')}>
            <div>
              <p className={kicker}>AGUA</p>
              <h3 className="mt-2.5 font-display text-[26px] leading-tight font-extrabold tracking-[-0.02em]">Sabes cuánta agua te queda, sin subir al tanque.</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">Cada recarga descuenta los litros filtrados, con la merma incluida.</p>
            </div>
            <div className="mt-8 flex items-end justify-center gap-8">
              <Tank label="Agua filtrada" liters="6.231 L de 10.000" pct={62} delay={0} />
              <Tank label="Agua cruda" liters="6.650 L de 10.000" pct={67} delay={0.3} />
            </div>
          </article>

          <article id="sin-internet" className={card}>
            <p className={kicker}>SIN INTERNET</p>
            <h3 className="mt-2.5 font-display text-2xl font-extrabold tracking-[-0.02em]">Se cae la conexión. La venta no.</h3>
            <div className="mt-5 space-y-2 text-sm">
              <div className="flex items-center justify-between rounded-[10px] bg-[#1B1E24] px-3 py-2.5">
                <span><span className="lp-blink text-warning">●</span> Sin conexión</span>
                <span className="font-mono text-muted-foreground">2 ventas guardadas</span>
              </div>
              <div className="flex items-center justify-between rounded-[10px] bg-[#1B1E24] px-3 py-2.5">
                <span><span className="text-success">●</span> Conexión de vuelta</span>
                <span className="font-mono text-success">enviadas ✓</span>
              </div>
            </div>
          </article>

          <article className={card}>
            <p className={kicker}>TASA BCV</p>
            <p className="lp-shine mt-2.5 font-display text-[44px] leading-none font-extrabold tracking-[-0.03em] tabular-nums">Bs {formatRate(bcvRate)}</p>
            <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">Se actualiza sola cada día. Cada precio en $ se muestra también en Bs.</p>
          </article>

          <article className={card}>
            <p className={kicker}>VENTAS DE LA SEMANA</p>
            <p className="mt-2.5 font-display text-3xl font-extrabold tabular-nums">$417,65</p>
            <div className="mt-4 flex h-24 items-end gap-2" aria-hidden>
              {[62, 100, 78, 74, 90, 84, 14].map((h, i) => (
                <span key={i} className={cn('lp-bar flex-1 rounded-t-md rounded-b-sm', i === 6 ? 'bg-[#6DA4FF]' : 'bg-primary')} style={{ height: `${h}%`, animationDelay: `${i * 0.08}s` }} />
              ))}
            </div>
          </article>

          <article className={card}>
            <p className={kicker}>EQUIPO CON PIN</p>
            <h3 className="mt-2.5 font-display text-2xl font-extrabold tracking-[-0.02em]">Cada vendedor entra con su PIN. Cada venta tiene nombre.</h3>
            <div className="mt-5 flex gap-3" aria-hidden>
              {[0, 0.3, 0.6, 0.9].map((d) => (
                <span key={d} className="lp-dot size-4 rounded-full" style={{ animationDelay: `${d}s` }} />
              ))}
            </div>
          </article>
        </div>
      </section>

      {/* STEPS */}
      <section className="mx-auto mt-32 max-w-6xl px-5 md:px-8">
        <div className="grid gap-8 md:grid-cols-3">
          {[
            { n: '01', t: 'Te damos de alta', d: 'Creamos tu planta con su enlace propio y tu usuario de dueño.', c: 'border-primary text-primary' },
            { n: '02', t: 'Cargas productos y equipo', d: 'Precios en $, existencias, cajas y el PIN de cada vendedor. Te ayudamos el mismo día.', c: 'border-[#6DA4FF] text-[#6DA4FF]' },
            { n: '03', t: 'Vendes ese mismo día', d: 'Abres turno y empiezas a cobrar en el mostrador y por la web.', c: 'border-foreground text-foreground' },
          ].map((s) => (
            <div key={s.n} className={cn('border-t-2 pt-5', s.c)}>
              <p className="font-display text-[56px] leading-none font-extrabold">{s.n}</p>
              <p className="mt-3 text-lg font-bold text-foreground">{s.t}</p>
              <p className="mt-1.5 text-[15px] leading-relaxed text-muted-foreground">{s.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* PLANS */}
      <section id="planes" className="relative mx-auto mt-36 max-w-5xl scroll-mt-24 px-5 md:px-8">
        <div className="text-center">
          <span className="inline-flex items-center rounded-full border border-primary/40 bg-primary/10 px-3.5 py-1 text-xs font-semibold text-[#6DA4FF]">
            Lanzamiento: 50 % de descuento en la instalación
          </span>
          <h2 className="mt-4 font-display text-4xl font-extrabold tracking-[-0.035em] md:text-5xl">Un plan para cada planta.</h2>
          <p className="mx-auto mt-3 max-w-xl text-muted-foreground">Dejamos tu planta configurada con tu catálogo, tanques, tasa BCV y capacitación al equipo.</p>
        </div>
        <div className="mt-10 grid gap-4 lg:grid-cols-2">
          <div className="flex flex-col rounded-[24px] border border-[#2B2F37] bg-[#14161A] p-7 md:p-8">
            <p className="text-lg font-bold">Plan Básico</p>
            <p className="mt-1 text-sm text-muted-foreground">Para llenaderos con venta en planta.</p>
            <p className="mt-6 font-display text-5xl font-extrabold tracking-tight tabular-nums">
              $15<span className="font-sans text-base font-medium text-muted-foreground"> / mes</span>
            </p>
            <p className="mt-2 text-xs text-muted-foreground">
              Instalación: <span className="line-through opacity-70">$100</span> <b className="text-foreground">$50</b>
            </p>
            <ul className="mt-6 flex-1 space-y-3 text-sm">
              {BASE_ITEMS.map((item) => (
                <li key={item} className="flex gap-2.5">
                  <Check className="mt-0.5 size-4 shrink-0 text-[#6DA4FF]" strokeWidth={2.5} aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
            <a
              href={wa('Hola, quiero solicitar una demo del Plan Básico ($15/mes) de LlenApp.')}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-8 flex h-12 items-center justify-center rounded-xl border border-[#2B2F37] font-bold transition-colors hover:border-[#6DA4FF]/60"
            >
              Solicitar Plan Básico
            </a>
          </div>
          <div className="rounded-[24px] bg-gradient-to-b from-[#6DA4FF] to-[#1553D6] p-px">
            <div className="flex h-full flex-col rounded-[23px] bg-[#16191E] p-7 md:p-8">
              <p className="flex items-center justify-between text-lg font-bold">
                Plan Pro
                <span className="rounded-full bg-[#1C2A45] px-2.5 py-1 text-xs text-[#6DA4FF]">Recomendado</span>
              </p>
              <p className="mt-1 text-sm text-muted-foreground">Para plantas que reparten y reciben pedidos web.</p>
              <p className="mt-6 font-display text-5xl font-extrabold tracking-tight tabular-nums">
                $29<span className="font-sans text-base font-medium text-muted-foreground"> / mes</span>
              </p>
              <p className="mt-2 text-xs text-muted-foreground">
                Instalación + portal QR: <span className="line-through opacity-70">$100</span> <b className="text-foreground">$50</b>
              </p>
              <ul className="mt-6 flex-1 space-y-3 text-sm">
                {PRO_ITEMS.map((item) => (
                  <li key={item} className="flex gap-2.5">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#6DA4FF]" strokeWidth={2.5} aria-hidden />
                    {item}
                  </li>
                ))}
              </ul>
              <a
                href={wa('Hola, quiero activar el Plan Pro ($29/mes) de LlenApp.')}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-8 flex h-12 items-center justify-center gap-2 rounded-xl bg-primary font-bold text-[#0F1114] shadow-[inset_0_-3px_0_#1553D6] transition-transform hover:-translate-y-px"
              >
                Activar Plan Pro <ArrowRight className="size-4" aria-hidden />
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="mx-auto mt-32 max-w-4xl scroll-mt-24 px-5 md:px-8">
        <h2 className="text-center font-display text-3xl font-extrabold tracking-[-0.03em] md:text-4xl">Preguntas antes de arrancar</h2>
        <div className="mt-8 divide-y divide-[#22252B] rounded-[20px] border border-[#2B2F37] bg-[#14161A]">
          {FAQS.map((item, idx) => {
            const open = openFaq === idx
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(open ? null : idx)}
                  aria-expanded={open}
                  className="flex w-full items-center justify-between gap-3 px-6 py-5 text-left"
                >
                  <span className="font-semibold">{item.q}</span>
                  <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden />
                </button>
                {open && <p className="px-6 pb-5 text-[15px] leading-relaxed text-muted-foreground">{item.a}</p>}
              </div>
            )
          })}
        </div>
        <p className="mt-5 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <ShieldCheck className="size-4 text-[#6DA4FF]" aria-hidden /> Cada planta en su espacio aislado, con auditoría y respaldo diario cifrado.
        </p>
      </section>

      {/* FINAL CTA */}
      <section ref={ctaRef} data-reveal={ctaReveal} className="relative mx-auto mt-32 max-w-6xl px-5 pb-28 text-center md:px-8">
        <div aria-hidden className="lp-glow pointer-events-none absolute top-0 left-1/2 h-80 w-[600px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(47,125,255,0.35),transparent)] blur-2xl" />
        <FillingTubes className="relative mx-auto h-[104px] w-[88px] text-foreground" />
        <h2 className="relative mx-auto mt-7 max-w-3xl font-display text-5xl leading-none font-extrabold tracking-[-0.04em] md:text-[56px]">
          Llena botellones.
          <br />
          Nosotros llevamos las cuentas.
        </h2>
        <div className="relative mt-8 flex flex-wrap justify-center gap-3">
          <a
            href="/demo1"
            className="inline-flex h-[54px] items-center gap-2 rounded-[14px] bg-primary px-7 font-bold text-[#0F1114] shadow-[inset_0_-3px_0_#1553D6,0_10px_30px_rgba(47,125,255,0.35)] transition-transform hover:-translate-y-0.5"
          >
            Ver la demo en vivo <ArrowRight className="size-4" aria-hidden />
          </a>
          <InstallAppButton variant="outline" size="lg" label="Instalar en este equipo" className="h-[54px] rounded-[14px] border-[#2B2F37] bg-[#16191E] px-7" />
        </div>
      </section>

      <footer className="border-t border-[#22252B]">
        <div className="mx-auto flex max-w-6xl flex-col gap-5 px-5 py-8 text-sm text-muted-foreground md:flex-row md:items-center md:justify-between md:px-8">
          <div className="space-y-1.5">
            <LlenappWordmark size="sm" className="text-foreground" />
            <p className="text-xs">ERP operativo no fiscal para plantas purificadoras y embotelladoras de agua.</p>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
            <Link to="/login" className="hover:text-foreground">Entrar al sistema</Link>
            <a href={WHATSAPP} target="_blank" rel="noopener noreferrer" className="hover:text-foreground">WhatsApp 0412-7558246</a>
            <a href="mailto:ventas@llenapp.com" className="hover:text-foreground">ventas@llenapp.com</a>
            <a href="mailto:ayuda@llenapp.com" className="hover:text-foreground">ayuda@llenapp.com</a>
            <span>© {CURRENT_YEAR} LlenApp</span>
          </div>
        </div>
      </footer>
    </div>
  )
}
