import { useEffect, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ArrowLeft } from 'lucide-react'
import { LlenappWordmark } from '@/components/Logo'

const UPDATED = '18 de diciembre de 2026'
const VERSION = '1.1'

type Section = { id: string; title: string; body: ReactNode }

const mail = (address: string) => (
  <a href={`mailto:${address}`} className="font-semibold text-primary-text underline-offset-2 hover:underline">{address}</a>
)

/**
 * Terms of service and privacy policy, public at /terminos.
 * Source: docs/Dossier-Legal-Abogado-LlenApp-v1.0.md. It only describes what the system does today:
 * when a feature changes, review the matching clause.
 */
const SECTIONS: Section[] = [
  {
    id: 'aceptacion',
    title: 'Quiénes somos y aceptación',
    body: (
      <>
        <p>
          Estos términos regulan el uso de LlenApp (<span className="font-mono text-[0.92em]">llenapp.com</span>), un sistema en la nube para
          la gestión operativa de plantas purificadoras, llenaderos de agua potable, embotelladoras y fábricas de hielo en Venezuela.
          En este documento, «LlenApp» o «el proveedor» es quien presta el servicio; «la planta» o «el suscriptor» es la empresa que
          contrata la suscripción; «usuarios» son las personas que la planta autoriza a entrar al sistema; y «consumidores» son los
          clientes de la planta que hacen pedidos por su portal.
        </p>
        <p>
          Al activar una cuenta, entrar al sistema o usar el portal de pedidos, aceptas estos términos. Si los aceptas en nombre de una
          empresa, declaras que tienes facultad para obligarla.
        </p>
      </>
    ),
  },
  {
    id: 'servicio',
    title: 'El servicio',
    body: (
      <>
        <p>
          La suscripción da acceso remoto a la aplicación web, que también se puede instalar como aplicación en computadoras, tablets y
          celulares. Incluye todas las funciones del plan único: punto de venta con PIN por vendedor y tarifas de planta, delivery y
          mayor; tasa BCV; caja por turnos con cierre ciego; verificación de pago móvil; portal de pedidos; despacho y app del chofer;
          directorio de clientes y botellones prestados; inventario de agua y productos; bitácora de calidad y mantenimiento; reportes
          y exportación a Excel; actualizaciones del sistema y respaldos automáticos.
        </p>
        <p>
          No incluye equipos (computadoras, tablets, impresoras térmicas, lectores), conexión a internet, ni asesoría contable,
          tributaria, legal o sanitaria. La planta aporta sus equipos y su conexión.
        </p>
      </>
    ),
  },
  {
    id: 'precio',
    title: 'Precio, pago y suspensión',
    body: (
      <>
        <p>
          La suscripción cuesta <strong>US$15 al mes por planta</strong>, sin costo de instalación ni de activación. Se paga por adelantado
          por períodos de treinta días, en dólares o en bolívares a la tasa oficial del Banco Central de Venezuela del día del pago.
        </p>
        <p>
          Si un pago se retrasa, LlenApp puede mostrar un aviso en el panel y mantener el servicio durante un período de gracia. Si el
          atraso continúa, puede suspender el acceso hasta que se regularice el pago. Durante la suspensión los datos de la planta se
          conservan sin cambios y vuelven a estar disponibles al renovar.
        </p>
        <p>
          LlenApp avisará con al menos treinta días de anticipación cualquier cambio de precio. El nuevo precio aplica desde el siguiente
          período que pague la planta.
        </p>
      </>
    ),
  },
  {
    id: 'cuentas',
    title: 'Cuentas, roles y acceso',
    body: (
      <>
        <p>
          El dueño de la planta administra quién entra al sistema y con qué rol: dueño, administrador, vendedor o estación de caja. Los
          vendedores entran al punto de venta con un PIN de cuatro dígitos; después de varios intentos fallidos el acceso con PIN se
          bloquea por un tiempo.
        </p>
        <p>
          Cada usuario debe guardar su contraseña o PIN en secreto, no compartirlo y avisar a la planta si sospecha un acceso indebido.
          La planta responde por lo que hagan los usuarios que autoriza y debe retirar el acceso de quien ya no trabaje con ella.
        </p>
      </>
    ),
  },
  {
    id: 'no-fiscal',
    title: 'Sistema no fiscal',
    body: (
      <>
        <p>
          <strong>LlenApp no es un sistema de facturación fiscal.</strong> No sustituye máquinas fiscales, imprentas autorizadas ni
          sistemas de facturación homologados por el SENIAT conforme a la Providencia Administrativa SNAT/2011/00071 y demás normativa
          tributaria aplicable.
        </p>
        <p>
          Las notas que genera el sistema, numeradas y con código QR, son notas de entrega de control interno y llevan la leyenda
          «Documento no fiscal». La planta es la única responsable de emitir sus documentos fiscales y de declarar y pagar sus tributos
          (IVA, ISLR, IGTF, patentes municipales y otros), y libera a LlenApp de cualquier multa o sanción derivada de usar una nota
          interna como documento fiscal.
        </p>
      </>
    ),
  },
  {
    id: 'pagos',
    title: 'Cobros y pagos',
    body: (
      <>
        <p>
          <strong>LlenApp no es una pasarela de pagos, un banco ni custodia dinero.</strong> El sistema solo registra los cobros que hace
          la planta y las referencias de pago móvil o USDT que reportan los vendedores o los consumidores, junto con el comprobante que
          adjunten.
        </p>
        <p>
          La planta debe verificar cada referencia en su banco o billetera antes de darla por cobrada. LlenApp no confirma pagos ante
          bancos y no responde por pagos falsos, reversados o mal reportados.
        </p>
      </>
    ),
  },
  {
    id: 'portal',
    title: 'Portal de pedidos',
    body: (
      <>
        <p>
          Cada planta puede publicar un enlace y un código QR para que sus consumidores pidan desde el celular, como invitados o con un
          perfil verificado por correo. La planta fija sus productos, precios, zonas y horarios de entrega, atiende los pedidos y
          responde ante sus consumidores por la entrega, el producto y los cobros.
        </p>
        <p>
          Los avisos por WhatsApp se envían desde el teléfono de la planta mediante enlaces directos: LlenApp no envía mensajes
          automáticos en nombre de la planta.
        </p>
      </>
    ),
  },
  {
    id: 'privacidad',
    title: 'Privacidad y datos personales',
    body: (
      <>
        <p>Según quién use el sistema, se tratan estos datos:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li><strong>Usuarios de la planta:</strong> nombre, correo, rol y el registro de sus acciones en el sistema.</li>
          <li>
            <strong>Consumidores:</strong> nombre, celular, dirección y zona de entrega para atender el pedido; la referencia y el
            comprobante si reportan un pago; y, si crean un perfil, el correo verificado y la cédula para identificarlos en sus próximos
            pedidos.
          </li>
          <li><strong>Operación de la planta:</strong> ventas, cobros, caja, inventario, clientes y bitácoras que la planta registra.</li>
        </ul>
        <p>
          La planta decide para qué usa los datos de sus consumidores y es la responsable de ese tratamiento. LlenApp los aloja y los
          procesa solo para prestar el servicio: no los vende, no los comparte con fines publicitarios y no los usa para contactar a los
          consumidores de la planta.
        </p>
        <p>
          Cualquier persona puede pedir acceso, corrección o eliminación de sus datos a la planta con la que trató o escribiendo a{' '}
          {mail('ayuda@llenapp.com')}. Un consumidor que pidió como invitado puede borrar los datos guardados en su teléfono con el botón
          «Limpiar» del portal.
        </p>
      </>
    ),
  },
  {
    id: 'seguridad',
    title: 'Seguridad y respaldos',
    body: (
      <>
        <p>
          Los datos de cada planta están separados de los de las demás en el servidor: una planta no puede ver ni modificar los registros
          de otra. Todo el tráfico viaja cifrado por HTTPS y las notas de entrega llevan una firma que permite verificar que no fueron
          alteradas.
        </p>
        <p>
          Las operaciones importantes (anulaciones, ajustes de caja, cambios de precios, de personal o de inventario) quedan en una
          bitácora con fecha y responsable, que los usuarios no pueden editar ni borrar. Cada día se hace un respaldo de la base de datos
          cifrado con AES-256.
        </p>
        <p>
          Ningún sistema es completamente invulnerable. Si LlenApp detecta un incidente que afecte los datos de una planta, se lo
          comunicará sin demora indebida y le explicará las medidas tomadas.
        </p>
      </>
    ),
  },
  {
    id: 'datos',
    title: 'Propiedad de los datos y exportación',
    body: (
      <p>
        Los datos que la planta registra (productos, ventas, clientes, movimientos de agua y demás) son suyos. Puede exportarlos a CSV
        o Excel desde los módulos que lo permiten mientras su cuenta esté activa. Al terminar la suscripción, la planta puede pedir una
        copia de sus datos y su eliminación escribiendo a {mail('ayuda@llenapp.com')}; las copias en los respaldos cifrados se eliminan
        a medida que esos respaldos se renuevan.
      </p>
    ),
  },
  {
    id: 'licencia',
    title: 'Licencia y propiedad intelectual',
    body: (
      <p>
        El software, su diseño, su documentación y la marca LlenApp son propiedad de LlenApp. La suscripción otorga a la planta una
        licencia de uso no exclusiva, intransferible y revocable mientras esté activa. No se permite copiar, revender, descompilar o
        hacer ingeniería inversa del sistema.
      </p>
    ),
  },
  {
    id: 'uso',
    title: 'Uso aceptable',
    body: (
      <>
        <p>No está permitido usar LlenApp para:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>registrar operaciones falsas o actividades ilícitas;</li>
          <li>intentar entrar a cuentas, datos o plantas que no te corresponden, o probar la seguridad del sistema sin autorización escrita;</li>
          <li>sobrecargar el servicio, automatizar pedidos falsos o interferir con su funcionamiento;</li>
          <li>cargar contenido que infrinja derechos de terceros.</li>
        </ul>
        <p>LlenApp puede suspender el acceso de una cuenta que incumpla estas reglas y avisará a la planta del motivo.</p>
      </>
    ),
  },
  {
    id: 'sanitario',
    title: 'Calidad del agua y responsabilidad sanitaria',
    body: (
      <p>
        La bitácora de calidad (TDS, pH, cloro y mantenimiento) es una herramienta de registro interno. LlenApp no certifica la
        potabilidad del agua ni sustituye análisis de laboratorio, permisos sanitarios o inspecciones del MPPS o del SACS. La calidad y
        la salubridad del producto son responsabilidad exclusiva de la planta.
      </p>
    ),
  },
  {
    id: 'disponibilidad',
    title: 'Disponibilidad, tasa e internet',
    body: (
      <>
        <p>
          LlenApp procura que el servicio esté disponible todo el tiempo, pero puede haber interrupciones por mantenimiento, fallas de
          proveedores o causas ajenas. El punto de venta necesita internet para validar el PIN y registrar las ventas.
        </p>
        <p>
          La tasa BCV se sincroniza a diario como referencia. La planta puede fijar una tasa manual antes de vender, y cada venta guarda la
          tasa con la que se cobró.
        </p>
      </>
    ),
  },
  {
    id: 'responsabilidad',
    title: 'Limitación de responsabilidad',
    body: (
      <p>
        En la medida que lo permita la ley, LlenApp no responde por lucro cesante, pérdida de ventas ni daños indirectos derivados del
        uso del sistema o de su indisponibilidad. La responsabilidad total de LlenApp frente a la planta no superará lo que esta haya
        pagado por la suscripción en los tres meses anteriores al hecho que la origine.
      </p>
    ),
  },
  {
    id: 'proveedores',
    title: 'Proveedores de infraestructura',
    body: (
      <p>
        Para prestar el servicio, LlenApp usa proveedores de nube reconocidos para el alojamiento web, la base de datos, el
        almacenamiento de comprobantes, los respaldos y el correo transaccional. Estos proveedores procesan los datos solo para
        operar su servicio y bajo sus propias medidas de seguridad.
      </p>
    ),
  },
  {
    id: 'cambios',
    title: 'Cambios en estos términos',
    body: (
      <p>
        LlenApp puede actualizar estos términos cuando cambie el servicio o la ley. Los cambios importantes se avisarán en el panel o por
        correo con al menos quince días de anticipación. Seguir usando el sistema después de esa fecha significa que aceptas la nueva
        versión. La fecha y la versión vigentes aparecen al inicio de esta página.
      </p>
    ),
  },
  {
    id: 'vigencia',
    title: 'Vigencia, terminación y ley aplicable',
    body: (
      <>
        <p>
          La suscripción rige desde la activación de la cuenta y se renueva cada mes mientras la planta siga pagando. La planta puede
          darla de baja en cualquier momento avisando antes del cierre del período en curso; no hay penalidad por cancelar ni reembolso
          del período ya pagado.
        </p>
        <p>
          Estos términos se rigen por las leyes de la República Bolivariana de Venezuela, en especial el Código de Comercio, el Código
          Civil y la Ley sobre Mensajes de Datos y Firmas Electrónicas.
        </p>
      </>
    ),
  },
  {
    id: 'contacto',
    title: 'Contacto',
    body: (
      <p>
        Soporte y datos personales: {mail('ayuda@llenapp.com')}. Ventas y suscripciones: {mail('ventas@llenapp.com')}. WhatsApp:{' '}
        <a href="https://wa.me/584127558246" target="_blank" rel="noopener noreferrer" className="font-semibold text-primary-text underline-offset-2 hover:underline">
          0412-7558246
        </a>
        .
      </p>
    ),
  },
]

export function TermsPage() {
  useEffect(() => {
    document.title = 'Términos y condiciones · LlenApp'
    window.scrollTo(0, 0)
  }, [])

  return (
    // Always dark, like the landing it comes from.
    <div className="dark min-h-svh bg-[#080D18] text-foreground">
      <header className="sticky top-0 z-30 border-b border-[#1A2438] bg-[#080D18]/90 backdrop-blur-md safe-top">
        <div className="mx-auto flex h-[68px] max-w-5xl items-center justify-between gap-4 px-6 md:px-10">
          <Link to="/" className="inline-flex shrink-0 items-center text-foreground" aria-label="LlenApp, inicio">
            <LlenappWordmark size="md" />
          </Link>
          <Link to="/" className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-[#24304A] px-4 text-sm font-semibold hover:border-[#5B77FF]/60">
            <ArrowLeft className="size-4" aria-hidden /> Volver al inicio
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 pt-14 pb-24 md:px-10 md:pt-20">
        <p className="font-mono text-xs tracking-[0.1em] text-primary-text">DOCUMENTO LEGAL</p>
        <h1 className="mt-3 font-display text-4xl leading-[1.02] font-extrabold tracking-[-0.035em] md:text-5xl">Términos y condiciones</h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted-foreground">
          Condiciones de la suscripción a LlenApp, del uso de las cuentas y del portal de pedidos, y la forma en que se tratan los datos.
        </p>
        <p className="mt-3 text-sm text-muted-foreground">Versión {VERSION} · Actualizado el {UPDATED}</p>

        <div className="mt-12 grid gap-10 lg:grid-cols-[220px_minmax(0,1fr)]">
          <nav aria-label="Contenido" className="lg:sticky lg:top-24 lg:self-start">
            <p className="text-xs font-semibold tracking-[0.08em] text-muted-foreground uppercase">Contenido</p>
            <ol className="mt-3 grid gap-1.5 text-sm sm:grid-cols-2 lg:grid-cols-1">
              {SECTIONS.map((s, i) => (
                <li key={s.id}>
                  <a href={`#${s.id}`} className="flex gap-2 text-muted-foreground hover:text-foreground">
                    <span className="w-5 shrink-0 font-mono text-xs leading-5 tabular-nums">{i + 1}.</span>
                    {s.title}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <article className="space-y-10">
            {SECTIONS.map((s, i) => (
              <section key={s.id} id={s.id} aria-labelledby={`${s.id}-titulo`} className="scroll-mt-24">
                <h2 id={`${s.id}-titulo`} className="font-display text-xl font-bold tracking-[-0.01em] md:text-2xl">
                  <span className="mr-2 text-primary-text tabular-nums">{i + 1}.</span>
                  {s.title}
                </h2>
                <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-[#C4CDDD]">{s.body}</div>
              </section>
            ))}
          </article>
        </div>
      </main>

      <footer className="border-t border-[#1A2438]">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-6 py-8 text-xs text-muted-foreground md:px-10">
          <LlenappWordmark size="sm" className="text-foreground" />
          <span>© {new Date().getFullYear()} LlenApp</span>
        </div>
      </footer>
    </div>
  )
}
