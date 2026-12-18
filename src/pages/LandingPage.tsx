import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router'
import {
  ArrowRight, Check, ChevronDown, ClipboardList, Coins, Download, Droplets, FlaskConical, MonitorSmartphone,
  ShieldCheck, ShoppingCart, Smartphone, Truck, UserRound, Vault, type LucideIcon,
} from 'lucide-react'
import { LlenappWordmark } from '@/components/Logo'
import { InstallAppButton } from '@/components/InstallAppButton'
import { formatRate, formatUsd } from '@/lib/format'
import { cn } from '@/lib/utils'

const WHATSAPP = 'https://wa.me/584127558246'
const wa = (text: string) => `${WHATSAPP}?text=${encodeURIComponent(text)}`

const WEEKLY_SALES_EXAMPLE = [
  { day: 'Lun', usd: 54.5 }, { day: 'Mar', usd: 72.25 }, { day: 'Mié', usd: 61.4 },
  { day: 'Jue', usd: 58 }, { day: 'Vie', usd: 85 }, { day: 'Sáb', usd: 64.5 }, { day: 'Dom', usd: 22 },
]
const WEEKLY_SALES_TOTAL = WEEKLY_SALES_EXAMPLE.reduce((sum, entry) => sum + entry.usd, 0)
const WEEKLY_SALES_MAX = Math.max(...WEEKLY_SALES_EXAMPLE.map(({ usd }) => usd))

/** Signature blue (Eléctrico) for the landing's calls to action, with white text for contrast. */
const CTA = 'bg-[#1F3BFF] text-white shadow-[inset_0_-2px_0_#1530C0]'

/** Everything the single plan includes. Only features that exist and work in the system today. */
const FEATURES: { icon: LucideIcon; title: string; items: string[] }[] = [
  {
    icon: ShoppingCart,
    title: 'Punto de venta',
    items: [
      'PIN de 4 dígitos por vendedor: cada venta queda con su nombre',
      'Atajos F1–F9 y teclado táctil en pantalla',
      'Tarifa de planta, delivery o mayor por producto',
      'Nota de entrega con QR verificable',
      'Anulación de ventas con motivo',
    ],
  },
  {
    icon: Coins,
    title: 'Tasa BCV y monedas',
    items: [
      'Tasa oficial del BCV actualizada a diario, o manual si la necesitas',
      'Precios en $ y Bs en todo el sistema',
      'Cobro mixto: efectivo $, efectivo Bs, punto, pago móvil y USDT',
      'Vuelto en $ o Bs, redondeado a billetes',
      'Cada venta guarda la tasa con la que se cobró',
    ],
  },
  {
    icon: Vault,
    title: 'Caja por turnos',
    items: [
      'Apertura con fondo en cada caja',
      'Egresos, retiros y depósitos con su motivo',
      'Cierre ciego por forma de pago y diferencias a la vista del dueño',
      'Ajustes del turno con motivo y responsable',
      'Unidades vendidas por producto en cada turno',
    ],
  },
  {
    icon: Smartphone,
    title: 'Pago móvil',
    items: [
      'Pagos del mostrador y de la web en una sola lista',
      'Verificación de cada referencia contra tu banco',
      'Bloqueo de referencias repetidas',
      'Capture del pago adjunto por el cliente',
    ],
  },
  {
    icon: MonitorSmartphone,
    title: 'Portal de pedidos',
    items: [
      'Enlace propio de tu planta y cartel QR para imprimir',
      'Pedido como invitado o con perfil verificado por correo',
      'Zonas y horarios de entrega',
      'Pago al recibir, o pago móvil y USDT con su referencia',
      'Seguimiento del pedido por enlace',
    ],
  },
  {
    icon: ClipboardList,
    title: 'Pedidos',
    items: [
      'Pedidos por teléfono con búsqueda por cédula o celular',
      'Estados de nuevo a entregado',
      'Pago y comprobante de cada pedido',
      'Ventas del mostrador que salen a domicilio ya cobradas',
    ],
  },
  {
    icon: Truck,
    title: 'Despacho y choferes',
    items: [
      'Asigna pedidos a cada chofer arrastrando o con un toque',
      'App del chofer para entregar y cobrar en la calle',
      'Botellones entregados y recogidos en cada entrega',
      'Aviso al cliente por WhatsApp',
      'Manifiesto de despacho para imprimir',
    ],
  },
  {
    icon: UserRound,
    title: 'Clientes',
    items: [
      'Ficha con cédula, celular, dirección y zona',
      'Historial de compras de cada cliente',
      'Botellones prestados por cliente',
      'Recordatorios de recompra por WhatsApp',
      'Exportación a Excel',
    ],
  },
  {
    icon: Droplets,
    title: 'Agua e inventario',
    items: [
      'Nivel de los tanques de agua cruda y filtrada',
      'Llenado de cisterna, filtrado y producción',
      'Recetas: cada producto descuenta sus litros',
      'Existencias por producto con ajustes justificados',
      'Avisos de poca agua y de productos agotados',
    ],
  },
  {
    icon: FlaskConical,
    title: 'Calidad del agua',
    items: [
      'Controles de TDS, pH y cloro con fecha y resultado',
      'Tareas de mantenimiento con su frecuencia',
      'Avisos de mantenimiento vencido',
    ],
  },
  {
    icon: Download,
    title: 'Reportes',
    items: [
      'Inicio con lo vendido hoy y en los últimos 7 días',
      'Ventas por día, producto, vendedor y forma de pago',
      'Agua vendida y totales en $ y Bs',
      'Exportación CSV para Excel o tu contador',
    ],
  },
  {
    icon: ShieldCheck,
    title: 'Equipo y seguridad',
    items: [
      'Roles de dueño, administrador, vendedor y estación de caja',
      'Bitácora de cambios con fecha y responsable',
      'Los datos de tu planta, separados de las demás',
      'Respaldos diarios cifrados',
      'Se instala como app en PC, tablet y celular',
    ],
  },
]

const FAQS = [
  {
    q: '¿Cuánto cuesta y cómo activo mi planta?',
    a: 'La suscripción cuesta US$15 al mes, sin cargo de instalación. Escríbenos por WhatsApp para activar tu cuenta y recibir el enlace de pedidos de tu planta.',
  },
  {
    q: '¿Qué necesito para empezar?',
    a: 'Puedes usar una computadora, una tablet o un celular con navegador e internet. Carga tus productos, asigna los PIN del personal y abre el primer turno.',
  },
  {
    q: '¿Puedo vender a distintos precios?',
    a: 'Sí. Cada producto puede tener precio de planta, delivery y mayor. En el POS puedes cambiar la tarifa por producto antes de cobrar.',
  },
  {
    q: '¿Cómo hacen pedidos mis clientes?',
    a: 'Compárteles el enlace o el QR de tu planta. Pueden pedir como invitados o verificar su correo para guardar sus datos y su dirección. Si reportan un Pago Móvil, tu equipo verifica la referencia.',
  },
  {
    q: '¿Cómo se actualiza la tasa del BCV?',
    a: 'El sistema sincroniza la tasa oficial a diario. También puedes fijar una tasa manual. Cada venta guarda la tasa que se usó al cobrar.',
  },
  {
    q: '¿Qué comprobante recibe el cliente?',
    a: 'LlenApp genera una nota de entrega para control interno, con número y QR. La planta emite por separado los documentos fiscales que le correspondan.',
  },
]

const TERMS = [
  {
    title: 'Suscripción y acceso',
    body: 'LlenApp se ofrece por US$15 al mes, sin cargo de instalación. El servicio incluye el acceso a la aplicación y sus herramientas de gestión. La planta proporciona sus equipos y su conexión a internet.',
  },
  {
    title: 'Uso de la cuenta',
    body: 'La planta administra quién puede entrar y qué permisos tiene cada persona. Cada usuario debe proteger sus credenciales y avisar a la planta si detecta un acceso indebido.',
  },
  {
    title: 'Pedidos y datos del cliente',
    body: 'El portal usa los datos de contacto y entrega para gestionar pedidos. Al crear un perfil, también guarda el correo verificado y la cédula para identificar al cliente. La planta gestiona sus pedidos y la atención a sus clientes.',
  },
  {
    title: 'Cobros y documentos',
    body: 'LlenApp registra los cobros y las referencias que reportan los clientes. Tu equipo confirma los pagos con su banco. Las notas de entrega son documentos de control interno. La planta se encarga de su facturación fiscal y de sus controles sanitarios.',
  },
]

const DEVICES = [
  { image: '/landing/panel.webp', alt: 'Panel con la gráfica de ventas de siete días' },
  { image: '/landing/pos-tablet.webp', alt: 'Punto de venta con catálogo, tarifas y carrito' },
  { image: '/landing/portal.webp', alt: 'Portal de pedidos de la planta' },
] as const

/** Where the single highlighted point of a screenshot sits (percent of the image). */
type Spot = { x: number; y: number; label: string }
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
  spot: Spot
}

/** Real screenshots of the demo plant (Agua Cristalina). Labels name features, never plant data. */
const MODULES: Module[] = [
  {
    key: 'pos',
    tab: 'Punto de venta',
    kicker: 'PUNTO DE VENTA',
    title: 'Cobra rápido, con el vuelto resuelto.',
    desc: 'Productos con atajos F1–F9, precios en $ y Bs con la tasa del día, teclado en pantalla y vuelto exacto o redondeado a billetes.',
    points: ['Cinco formas de pago en una misma venta', 'Nota de entrega con QR'],
    img: '/landing/cobro.webp',
    alt: 'Punto de venta cobrando con teclado en pantalla y sistema de vuelto',
    spot: { x: 84, y: 72, label: 'Sistema de vuelto' },
  },
  {
    key: 'caja',
    tab: 'Caja',
    kicker: 'CAJA POR TURNOS',
    title: 'Cierra la caja sabiendo qué se vendió.',
    desc: 'Apertura, gastos, retiros y cierre ciego por forma de pago, con las unidades vendidas en la misma pantalla.',
    points: ['Diferencias por forma de pago', 'Unidades vendidas por producto', 'Historial de turnos para Excel'],
    img: '/landing/caja.webp',
    alt: 'Caja con turno abierto y unidades vendidas',
    spot: { x: 25, y: 33, label: 'Unidades vendidas' },
  },
  {
    key: 'pedidos',
    tab: 'Pedidos',
    kicker: 'PEDIDOS',
    title: 'Cada pedido con su pago a la vista.',
    desc: 'Pedidos por teléfono y por la web en un solo lugar: quién pagó, quién falta y en qué estado va cada uno.',
    points: ['Estados de nuevo a entregado', 'Pago y comprobante de cada pedido', 'Búsqueda por nombre, teléfono o número'],
    img: '/landing/pedidos.webp',
    alt: 'Lista de pedidos con su estado y su pago',
    spot: { x: 84, y: 25, label: 'Estado y pago' },
  },
  {
    key: 'despacho',
    tab: 'Despacho',
    kicker: 'DESPACHO',
    title: 'Asigna pedidos a tus choferes con un toque.',
    desc: 'Arrastra un pedido hasta el chofer o toca su nombre. Despacha todos los pedidos de una ruta a la vez.',
    points: ['Vista por estado o por chofer', 'Aviso al cliente por WhatsApp', 'Manifiesto imprimible por turno'],
    img: '/landing/despacho.webp',
    alt: 'Despacho con pedidos agrupados por chofer',
    spot: { x: 68, y: 30, label: 'Pedidos por chofer' },
  },
  {
    key: 'pagos',
    tab: 'Pago móvil',
    kicker: 'PAGO MÓVIL',
    title: 'Verifica cada referencia en segundos.',
    desc: 'Los pagos móviles del mostrador y de la web llegan a una sola lista. Compara con tu banco y márcalos.',
    points: ['Referencia, monto en Bs y en $', 'Enlace a la nota de cada pago', 'Historial de lo revisado'],
    img: '/landing/pagos.webp',
    alt: 'Lista de pagos móviles por verificar',
    spot: { x: 92.5, y: 25, label: 'Verificar con un toque' },
  },
  {
    key: 'agua',
    tab: 'Agua',
    kicker: 'AGUA',
    title: 'Sabes cuánta agua te queda, sin subir al tanque.',
    desc: 'Cada recarga descuenta litros filtrados, con merma incluida. Registra cisternas, filtrado y producción de hielo.',
    points: ['Nivel de cada tanque', 'Movimientos con fecha y motivo', 'Agua filtrada y cruda por separado'],
    img: '/landing/agua.webp',
    alt: 'Niveles de los tanques de agua filtrada y cruda',
    spot: { x: 55, y: 30, label: 'Nivel de cada tanque' },
  },
  {
    key: 'clientes',
    tab: 'Clientes',
    kicker: 'CLIENTES',
    title: 'Conoce a tus clientes y tus botellones.',
    desc: 'Cuánto compra cada cliente, cuándo fue la última vez, a quién recordarle y cuántos botellones tiene prestados.',
    points: ['Botellones prestados por cliente', 'Recordatorios de recompra', 'Exportar a Excel'],
    img: '/landing/clientes.webp',
    alt: 'Base de clientes con botellones prestados',
    spot: { x: 30, y: 45, label: 'Botellones prestados' },
  },
  {
    key: 'calidad',
    tab: 'Calidad',
    kicker: 'CALIDAD',
    title: 'La bitácora sanitaria, siempre al día.',
    desc: 'Controles de TDS, pH y cloro por punto de muestra, y las tareas de mantenimiento de filtros, lámparas y tanques.',
    points: ['Controles con fecha y resultado', 'Avisos de mantenimiento vencido', 'Lista para la inspección'],
    img: '/landing/calidad.webp',
    alt: 'Calidad del agua y mantenimiento de la planta',
    spot: { x: 92.5, y: 48, label: 'Mantenimiento al día' },
  },
  {
    key: 'reportes',
    tab: 'Reportes',
    kicker: 'REPORTES',
    title: 'Tus números, sin hacer cuentas.',
    desc: 'Ventas por forma de pago, por producto, por vendedor y por día, con agua vendida y exportación a Excel.',
    points: ['Hoy, 7 días o el mes', 'Totales en $ y en Bs', 'CSV para tu contador'],
    img: '/landing/reportes.webp',
    alt: 'Reportes de ventas por forma de pago, producto, vendedor y día',
    spot: { x: 78, y: 40, label: 'Ventas por producto' },
  },
  {
    key: 'portal',
    tab: 'Pedidos web',
    kicker: 'PORTAL DE PEDIDOS',
    title: 'Tus clientes piden desde su celular.',
    desc: 'Cada planta tiene su enlace propio. El cliente elige, deja su dirección y paga al recibir o por pago móvil.',
    points: ['Sin registro ni contraseñas', 'Pago móvil reportado con su referencia', 'Seguimiento del pedido por enlace'],
    img: '/landing/portal.webp',
    alt: 'Portal de pedidos de la planta en un celular',
    phone: true,
    spot: { x: 77, y: 51, label: 'Catálogo de productos' },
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
    <div className={cn('rounded-[18px] border border-[#2C3A58]', className)}>
      <div className="overflow-hidden rounded-[17px] bg-[#0B111D]">
        <div className="flex h-9 items-center gap-2 border-b border-[#1A2438] px-3.5">
          <span className="size-2.5 rounded-full bg-[#24304A]" />
          <span className="size-2.5 rounded-full bg-[#24304A]" />
          <span className="size-2.5 rounded-full bg-[#24304A]" />
          <span className="ml-3 hidden h-[22px] max-w-sm flex-1 items-center rounded-md bg-[#121A29] px-2.5 font-mono text-[11px] text-muted-foreground sm:inline-flex">
            {url}
          </span>
        </div>
        {children}
      </div>
    </div>
  )
}

/**
 * One highlighted point per screenshot. The label sits on whichever side has room
 * (left of points on the right half, above points near the bottom), so it is never cut.
 * It replays its entrance every time its module is shown.
 */
function Hotspot({ spot }: { spot: Spot }) {
  const toLeft = spot.x > 60
  const above = spot.y > 70
  return (
    <span className="absolute size-0" style={{ left: `${spot.x}%`, top: `${spot.y}%` }}>
      <span aria-hidden className="lp-ring absolute -top-6 -left-6 size-12 rounded-full border-2 border-[#2F7DFF]" />
      <span aria-hidden className="lp-ring absolute -top-6 -left-6 size-12 rounded-full border-2 border-[#2F7DFF]" style={{ animationDelay: '.9s' }} />
      <span aria-hidden className="lp-pop absolute -top-2 -left-2 size-4 rounded-full border-2 border-[#F2F6FF] bg-primary shadow-[0_0_0_6px_rgba(47,125,255,0.28)]" />
      <span
        className={cn(
          'absolute flex items-center gap-2 rounded-xl border border-primary/50 bg-[#0B111D]/95 px-3 py-2 text-[13px] font-semibold whitespace-nowrap text-foreground shadow-[0_12px_28px_rgba(0,0,0,0.5)] backdrop-blur-sm',
          toLeft ? 'right-5 lp-label-l' : 'left-5 lp-label-r',
          above ? 'bottom-3' : 'top-3',
        )}
      >
        <span className="size-1.5 rounded-full bg-primary" aria-hidden />
        {spot.label}
      </span>
    </span>
  )
}

const ROTATE_MS = 6500

function ModuleShowcase() {
  const [active, setActive] = useState(0)
  const [cycle, setCycle] = useState(0)

  // Moves to the next module every few seconds, always. Picking a tab restarts the count.
  // (It used to pause on hover/focus: after clicking a tab the focus stayed there and it
  // never moved again.)
  useEffect(() => {
    const t = window.setTimeout(() => {
      setActive((a) => (a + 1) % MODULES.length)
      setCycle((c) => c + 1)
    }, ROTATE_MS)
    return () => window.clearTimeout(t)
  }, [active, cycle])

  const m = MODULES[active]

  return (
    <section
      id="modulos"
      className="mx-auto mt-28 max-w-6xl scroll-mt-24 px-6 md:mt-32 md:px-10"
    >
      <p className="text-center font-mono text-xs tracking-[0.12em] text-[#2F7DFF]">EL SISTEMA, POR DENTRO</p>
      <h2 className="mx-auto mt-3 max-w-3xl text-center font-display text-4xl leading-[1.02] font-extrabold tracking-[-0.035em] md:text-5xl">
        Explora las herramientas de LlenApp
      </h2>

      <div role="tablist" aria-label="Módulos" className="mx-auto mt-9 mb-9 flex max-w-4xl flex-wrap justify-center gap-2">
        {MODULES.map((mod, i) => (
          <button
            key={mod.key}
            type="button"
            role="tab"
            aria-selected={i === active}
            onClick={() => {
              setActive(i)
              setCycle((c) => c + 1)
            }}
            className={cn(
              'relative h-10 overflow-hidden rounded-xl border px-4 text-sm font-semibold transition-colors',
              i === active ? 'border-primary bg-[#142154] text-foreground' : 'border-[#24304A] bg-[#0B111D] text-muted-foreground hover:text-foreground',
            )}
          >
            {mod.tab}
            {i === active && (
              <span
                key={cycle}
                aria-hidden
                className="lp-progress absolute bottom-0 left-0 h-0.5 bg-primary"
                style={{ animationDuration: `${ROTATE_MS}ms` }}
              />
            )}
          </button>
        ))}
      </div>

      <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
        <div key={`t-${m.key}`} className="lp-fade text-center" aria-live="polite">
          <p className="font-mono text-xs tracking-[0.1em] text-[#2F7DFF]">{m.kicker}</p>
          <h3 className="mt-2.5 font-display text-3xl leading-[1.05] font-extrabold tracking-[-0.03em] md:text-[34px]">{m.title}</h3>
          <p className="mt-3.5 text-base leading-relaxed text-muted-foreground">{m.desc}</p>
          <ul className="mx-auto mt-5 grid w-fit gap-2.5 text-left">
            {m.points.map((p) => (
              <li key={p} className="flex gap-2.5 text-[15px]">
                <span className="flex size-5 shrink-0 items-center justify-center rounded-md bg-[#142154] text-[#2F7DFF]">
                  <Check className="size-3" strokeWidth={3} aria-hidden />
                </span>
                {p}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative">
          <BrowserFrame url={m.phone ? 'llenapp.com/tu-planta · vista del cliente' : 'llenapp.com · Agua Cristalina (demo)'} className="relative shadow-[0_30px_70px_rgba(0,0,0,0.5)]">
            {/* Every screenshot stays mounted: switching is a cross-fade, never a blank frame. */}
            <div className="relative aspect-[16/10] bg-[#0B111D]">
              {MODULES.map((mod, i) => (
                <div
                  key={mod.key}
                  aria-hidden={i !== active}
                  className={cn('absolute inset-0 transition-opacity duration-700 ease-out', i === active ? 'opacity-100' : 'pointer-events-none opacity-0')}
                >
                  {mod.phone ? (
                    <div className="flex h-full items-center justify-center bg-[#0A0F1B] py-[3%]">
                      <div className="relative h-full rounded-[28px] border border-[#24304A] bg-[#121A29] p-1.5">
                        <div className="relative h-full">
                          <img src={mod.img} alt={mod.alt} className="block h-full w-auto rounded-[22px]" loading="lazy" />
                          {i === active && <Hotspot key={cycle} spot={mod.spot} />}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      <img src={mod.img} alt={mod.alt} className="block h-full w-full object-cover object-top" loading="lazy" />
                      {i === active && <Hotspot key={cycle} spot={mod.spot} />}
                    </>
                  )}
                </div>
              ))}
            </div>
          </BrowserFrame>
        </div>
      </div>
    </section>
  )
}

const card = 'rounded-[22px] border border-[#24304A] bg-[#0B111D] p-6 text-center md:p-7'
const kicker = 'font-mono text-xs tracking-[0.1em] text-[#2F7DFF]'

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
    <div className="dark relative min-h-svh overflow-x-clip bg-[#080D18] text-foreground">
      <header className="sticky top-0 z-30 border-b border-[#1A2438] bg-[#080D18]/90 backdrop-blur-md safe-top">
        <div className="mx-auto flex h-[68px] max-w-6xl items-center justify-between gap-4 px-6 md:px-10">
          <Link to="/" className="inline-flex shrink-0 items-center text-foreground" aria-label="LlenApp, inicio">
            <LlenappWordmark size="md" />
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-medium text-muted-foreground md:flex" aria-label="Secciones">
            <a href="#modulos" className="transition-colors hover:text-foreground">Módulos</a>
            <a href="#planta" className="transition-colors hover:text-foreground">Tu planta</a>
            <a href="#planes" className="transition-colors hover:text-foreground">Funciones y precio</a>
            <a href="#faq" className="transition-colors hover:text-foreground">Preguntas</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link to="/login" className="hidden h-10 items-center px-3 text-sm font-semibold text-foreground sm:inline-flex">
              Entrar
            </Link>
            <a
              href="/demo"
              className={cn('inline-flex h-10 items-center rounded-[10px] px-4 text-sm font-bold transition-transform hover:-translate-y-px', CTA)}
            >
              Ver demo
            </a>
          </div>
        </div>
      </header>

      {/* HERO */}
      <section className="relative px-5 pt-20 md:px-8 md:pt-24">
        <div className="lp-rise relative mx-auto max-w-4xl text-center">
          <p className="inline-flex h-[34px] items-center gap-2 rounded-full border border-[#24304A] bg-[#0E1522] px-4 text-[13px] text-muted-foreground">
            <span className="size-1.5 rounded-full bg-primary" aria-hidden />
            ERP para plantas purificadoras y embotelladoras de agua
          </p>
          <h1 className="mt-7 font-display text-5xl leading-[0.98] font-extrabold tracking-[-0.04em] sm:text-6xl md:text-7xl">
            El sistema que mueve <br className="hidden sm:block" />
            tu planta de agua.
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-muted-foreground md:text-[19px]">
            Vende en dólares y bolívares, cuadra la caja en minutos y despacha pedidos a domicilio. Un solo sistema para el
            mostrador, la oficina y la calle.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <a
              href={wa('Hola, quiero activar LlenApp para mi planta.')}
              target="_blank"
              rel="noopener noreferrer"
              className={cn('inline-flex h-[54px] items-center gap-2 rounded-[14px] px-7 text-base font-bold transition-transform hover:-translate-y-0.5', CTA)}
            >
              Empieza hoy <ArrowRight className="size-4" aria-hidden />
            </a>
            <a href="/demo" className="inline-flex h-[54px] items-center rounded-[14px] border border-[#24304A] bg-[#0E1522] px-7 text-base font-semibold hover:border-[#2F7DFF]/60">
              Ver la demo
            </a>
          </div>
        </div>

        <figure className="mx-auto mt-12 max-w-6xl md:mt-14">
          <div className="relative mx-auto aspect-[6/5] max-w-5xl isolate sm:aspect-[8/5]">
            <div className="absolute top-[3%] left-0 w-[88%] sm:left-[1%] sm:w-[77%]">
              <div className="relative mx-auto w-[95%] rounded-t-[11px] border border-[#595E67] bg-[#21242A] p-[4px] pt-[8px] shadow-xl sm:rounded-t-2xl sm:p-[8px] sm:pt-[13px]">
                <span aria-hidden className="absolute top-[3px] left-1/2 size-[3px] -translate-x-1/2 rounded-full bg-[#717885] sm:top-[5px] sm:size-1" />
                <img src={DEVICES[0].image} alt={DEVICES[0].alt} className="block aspect-[8/5] w-full rounded-t-sm object-cover" fetchPriority="high" />
              </div>
              <div aria-hidden className="mx-auto h-2 rounded-b-xl border border-[#656B76] bg-[#3A3F47] sm:h-3.5">
                <div className="mx-auto h-1 w-1/6 rounded-b-md bg-[#656B76]" />
              </div>
            </div>
            <div className="absolute top-[37%] right-[11%] z-10 w-[68%] sm:top-[29%] sm:right-[10%] sm:w-[51%]">
              <div className="relative overflow-hidden rounded-[12px] border border-[#666B75] bg-[#24272D] p-[4px] shadow-[0_16px_32px_#0009] sm:rounded-[22px] sm:p-[9px]">
                <span aria-hidden className="absolute top-[1px] left-1/2 size-[2px] -translate-x-1/2 rounded-full bg-[#828894] sm:top-[3px] sm:size-1" />
                <img src={DEVICES[1].image} alt={DEVICES[1].alt} className="block aspect-[4/3] w-full rounded-[8px] object-cover sm:rounded-[13px]" />
              </div>
            </div>
            <div className="absolute right-0 bottom-[3%] z-20 w-[23%] sm:right-[1%] sm:w-[17%]">
              <div className="relative overflow-hidden rounded-[13px] border border-[#6B707B] bg-[#25282E] p-[3px] shadow-[0_12px_24px_#000A] sm:rounded-[24px] sm:p-[6px]">
                <span aria-hidden className="absolute top-[5px] left-1/2 z-10 h-[3px] w-[20%] -translate-x-1/2 rounded-full bg-[#25282E] sm:top-[8px] sm:h-1.5" />
                <img src={DEVICES[2].image} alt={DEVICES[2].alt} className="block aspect-[9/17] w-full rounded-[9px] object-cover object-top sm:rounded-[17px]" />
              </div>
            </div>
          </div>
        </figure>
      </section>

      {/* CAPABILITIES */}
      <section className="mx-auto mt-28 max-w-5xl px-6 md:px-10">
        <p className="text-center text-sm text-muted-foreground">Hecho en Venezuela para plantas purificadoras y embotelladoras de agua</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2.5">
          {['Tasa BCV automática', 'Pago móvil verificado', 'Vuelto en $ y Bs', 'Choferes y rutas', 'Bitácora sanitaria'].map((c) => (
            <span key={c} className="inline-flex h-10 items-center gap-2 rounded-full border border-[#24304A] bg-[#0B111D] px-4 text-sm font-medium">
              <span className="size-1.5 rounded-full bg-primary" aria-hidden /> {c}
            </span>
          ))}
        </div>
      </section>

      <ModuleShowcase />

      {/* BENTO */}
      <section id="planta" ref={bentoRef} data-reveal={bentoReveal} className="mx-auto mt-28 md:mt-36 max-w-6xl scroll-mt-24 px-6 md:px-10">
        <h2 className="mx-auto max-w-3xl text-center font-display text-4xl leading-[1.02] font-extrabold tracking-[-0.035em] md:text-5xl">
          Ventas, caja y equipo bajo control
        </h2>
        <div className="mt-10 grid gap-4 md:grid-cols-2">
          <article className={card}>
            <p className={kicker}>CIERRE DE CAJA</p>
            <h3 className="mt-2.5 font-display text-2xl font-extrabold tracking-[-0.02em]">Cada turno tiene su cuadre.</h3>
            <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
              El vendedor registra lo que contó y el dueño revisa las diferencias por forma de pago.
            </p>
          </article>

          <article className={card}>
            <p className={kicker}>TASA BCV</p>
            <p className="mt-2.5 font-display text-[44px] leading-none font-extrabold tracking-[-0.03em] tabular-nums">Bs {formatRate(bcvRate)}</p>
            <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">Se actualiza sola cada día. Cada precio en $ se muestra también en Bs.</p>
          </article>

          <article className={card}>
            <h3 className={kicker}>VENTAS DE LA SEMANA</h3>
            <p className="mt-2.5 font-display text-3xl font-extrabold tabular-nums">{formatUsd(WEEKLY_SALES_TOTAL)}</p>
            <p className="mt-1 text-xs text-muted-foreground">Ejemplo en USD</p>
            <ul className="mt-5 grid grid-cols-7 gap-1.5 sm:gap-2">
              {WEEKLY_SALES_EXAMPLE.map(({ day, usd }) => (
                <li key={day} className="min-w-0 text-center">
                  <div className="flex h-24 items-end px-0.5 sm:h-28" aria-hidden>
                    <div className="w-full rounded-t-sm bg-primary" style={{ height: `${usd / WEEKLY_SALES_MAX * 100}%` }} />
                  </div>
                  <div className="mt-2 text-[11px] font-semibold capitalize text-foreground sm:text-xs">{day}</div>
                  <div className="mt-0.5 text-[9px] font-medium whitespace-nowrap text-muted-foreground tabular-nums min-[380px]:text-[10px] sm:text-xs">${usd.toFixed(2).replace('.', ',')}</div>
                </li>
              ))}
            </ul>
          </article>

          <article className={card}>
            <p className={kicker}>EQUIPO CON PIN</p>
            <h3 className="mt-2.5 font-display text-2xl font-extrabold tracking-[-0.02em]">Cada vendedor entra con su PIN. Cada venta tiene nombre.</h3>
            <div className="mt-5 flex justify-center gap-3" aria-hidden>
              {[0, 0.3, 0.6, 0.9].map((d) => (
                <span key={d} className="lp-dot size-4 rounded-full" style={{ animationDelay: `${d}s` }} />
              ))}
            </div>
          </article>
        </div>
      </section>

      <section aria-labelledby="pasos-titulo" className="mx-auto mt-24 max-w-6xl px-6 md:mt-32 md:px-10">
        <h2 id="pasos-titulo" className="text-center font-display text-3xl font-extrabold tracking-tight md:text-4xl">Pasos para empezar</h2>
        <ol className="mt-8 grid overflow-hidden rounded-2xl border border-[#24304A] bg-[#0B111D] md:grid-cols-3">
          {[
            { title: 'Cuéntanos sobre tu planta', description: 'Dinos cómo vendes, cobras y repartes para ayudarte a configurar LlenApp.' },
            { title: 'Activa tu cuenta', description: 'Paga el primer mes y recibe tu acceso y el enlace de pedidos de tu planta.' },
            { title: 'Empieza a vender', description: 'Agrega tus productos, asigna los PIN y abre el primer turno.' },
          ].map((step, index) => (
            <li key={step.title} className="flex flex-col items-center gap-3 border-[#24304A] p-5 text-center [&+li]:border-t md:p-7 md:[&+li]:border-t-0 md:[&+li]:border-l">
              <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg border border-[#33415F] bg-[#121A29] font-mono text-sm font-semibold text-foreground">{index + 1}</span>
              <div>
                <h3 className="font-display text-lg font-bold">{step.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{step.description}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section id="planes" aria-labelledby="planes-titulo" className="mx-auto mt-28 max-w-6xl scroll-mt-24 px-6 md:mt-36 md:px-10">
        <h2 id="planes-titulo" className="text-center font-display text-3xl font-extrabold tracking-tight md:text-4xl">Todo lo que incluye LlenApp</h2>
        <p className="mx-auto mt-3 max-w-2xl text-center text-sm leading-relaxed text-muted-foreground sm:text-base">
          Un solo plan con todas las funciones. Sin módulos aparte ni costo de instalación.
        </p>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, items }) => (
            <li key={title} className="rounded-[22px] border border-[#24304A] bg-[#0B111D] p-6">
              <div className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#142154] text-[#2F7DFF]">
                  <Icon className="size-5" aria-hidden />
                </span>
                <h3 className="font-display text-lg font-bold tracking-[-0.01em]">{title}</h3>
              </div>
              <ul className="mt-4 grid gap-2.5">
                {items.map((item) => (
                  <li key={item} className="flex gap-2.5 text-sm leading-snug text-[#C4CDDD]">
                    <Check className="mt-0.5 size-4 shrink-0 text-[#2F7DFF]" strokeWidth={3} aria-hidden />
                    {item}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
        <div className="mx-auto mt-8 max-w-2xl rounded-[24px] border border-[#24304A] bg-[#0B111D] p-7 text-center md:p-10">
          <h3 className="font-display text-3xl font-extrabold tracking-tight">LlenApp para tu planta</h3>
          <p className="mt-4 font-display text-5xl font-extrabold tracking-tight tabular-nums">
            $15<span className="font-sans text-base font-medium text-muted-foreground"> / mes</span>
          </p>
          <p className="mt-2 text-sm text-muted-foreground">Sin costo de instalación.</p>
          <a
            href={wa('Hola, quiero activar LlenApp para mi planta ($15/mes).')}
            target="_blank"
            rel="noopener noreferrer"
            className={cn('mt-8 inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-6 font-bold transition-transform hover:-translate-y-0.5', CTA)}
          >
            Activar mi planta <ArrowRight className="size-4" aria-hidden />
          </a>
        </div>
      </section>

      <section id="faq" aria-labelledby="faq-title" className="mx-auto mt-24 max-w-4xl scroll-mt-24 px-6 md:mt-32 md:px-10">
        <h2 id="faq-title" className="text-center font-display text-3xl font-extrabold tracking-tight md:text-4xl">Preguntas frecuentes</h2>
        <div className="mt-8 divide-y divide-[#1F2A40] rounded-2xl border border-[#24304A] bg-[#0B111D]">
          {FAQS.map((item, idx) => {
            const open = openFaq === idx
            return (
              <div key={item.q}>
                <h3>
                  <button type="button" onClick={() => setOpenFaq(open ? null : idx)}
                    aria-expanded={open} aria-controls={`faq-answer-${idx}`}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left font-semibold hover:text-primary sm:px-6">
                    {item.q}
                    <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden />
                  </button>
                </h3>
                <p id={`faq-answer-${idx}`} hidden={!open} className="px-5 pb-5 text-sm leading-relaxed text-muted-foreground sm:px-6 sm:text-[15px]">
                  {item.a}
                </p>
              </div>
            )
          })}
        </div>
        <p className="mt-5 text-center text-sm text-muted-foreground">
          ¿Tienes otra pregunta? <a href={wa('Hola, tengo una pregunta sobre LlenApp.')} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline">Escríbenos por WhatsApp</a>
        </p>
      </section>

      <section id="terminos" aria-labelledby="terminos-title" className="mx-auto mt-20 max-w-4xl scroll-mt-24 px-6 md:px-10">
        <h2 id="terminos-title" className="text-center font-display text-2xl font-extrabold tracking-tight md:text-3xl">Términos y condiciones</h2>
        <p className="mx-auto mt-2 max-w-xl text-center text-sm leading-relaxed text-muted-foreground">Resumen de la suscripción, el uso de la cuenta y el manejo de los pedidos.</p>
        <details className="group mt-5 rounded-2xl border border-[#24304A] bg-[#0B111D]">
          <summary className="flex cursor-pointer list-none items-center justify-center gap-2 px-5 py-4 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            Leer condiciones del servicio
            <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
          </summary>
          <div className="grid gap-5 border-t border-[#1F2A40] p-5 text-center sm:grid-cols-2 sm:p-7">
            {TERMS.map((section) => (
              <div key={section.title}>
                <h3 className="font-semibold">{section.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{section.body}</p>
              </div>
            ))}
            <p className="text-sm text-muted-foreground sm:col-span-2">
              Consultas sobre tu suscripción o tus datos: <a href="mailto:ayuda@llenapp.com" className="font-semibold text-primary hover:underline">ayuda@llenapp.com</a>.
            </p>
          </div>
        </details>
      </section>

      {/* FINAL CTA */}
      <section ref={ctaRef} data-reveal={ctaReveal} className="relative mx-auto mt-28 md:mt-32 max-w-6xl px-5 pb-28 text-center md:px-8">
        <FillingTubes className="relative mx-auto h-[104px] w-[88px] text-foreground" />
        <h2 className="relative mx-auto mt-7 max-w-3xl font-display text-5xl leading-none font-extrabold tracking-[-0.04em] md:text-[56px]">
          Llena botellones.
          <br />
          Nosotros llevamos las cuentas.
        </h2>
        <div className="relative mt-8 flex flex-wrap justify-center gap-3">
          <a
            href={wa('Hola, quiero activar LlenApp para mi planta.')}
            target="_blank"
            rel="noopener noreferrer"
            className={cn('inline-flex h-[54px] items-center gap-2 rounded-[14px] px-7 font-bold transition-transform hover:-translate-y-0.5', CTA)}
          >
            Empieza hoy <ArrowRight className="size-4" aria-hidden />
          </a>
          <InstallAppButton variant="outline" size="lg" label="Instalar en este equipo" className="h-[54px] rounded-[14px] border-[#24304A] bg-[#0E1522] px-7" />
        </div>
      </section>

      <footer className="border-t border-[#1A2438]">
        <div className="mx-auto flex max-w-6xl flex-col gap-5 px-5 py-8 text-sm text-muted-foreground md:flex-row md:items-center md:justify-between md:px-8">
          <div className="space-y-1.5">
            <LlenappWordmark size="sm" className="text-foreground" />
            <p className="text-xs">ERP operativo no fiscal para plantas purificadoras y embotelladoras de agua.</p>
          </div>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
            <Link to="/login" className="hover:text-foreground">Entrar al sistema</Link>
            <a href="#terminos" className="hover:text-foreground">Términos y condiciones</a>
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
