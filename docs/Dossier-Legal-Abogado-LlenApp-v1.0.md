# Acuerdo de Suscripción SaaS, Términos de Uso y Marco Técnico–Legal — LlenApp v1.0

**Entre:** **Adrián Alessandro**, en su carácter de **CEO & Fundador de LlenApp** (en adelante, **"EL PROVEEDOR"**), correo de contacto `alessandro@llenapp.com`, y la planta purificadora de agua o fábrica de hielo cuyos datos figuran al pie del presente instrumento (en adelante, **"EL CLIENTE"** o **"EL SUSCRIPTOR"**).

> **Declaración Preliminar:** El presente documento establece los Términos y Condiciones Generales de Suscripción, Licencia de Uso de Software como Servicio (SaaS), Privacidad de Datos y Deslinde de Responsabilidad Fiscal y Operativa que rigen la relación comercial y técnica entre **EL PROVEEDOR** y **EL CLIENTE** respecto a la plataforma **LlenApp** (`https://llenapp.com` y `https://control.llenapp.com`).

---

## CLÁUSULA PRIMERA. Objeto y Naturaleza de la Suscripción

1.1. **Objeto:** Mediante la suscripción a **LlenApp**, **EL PROVEEDOR** concede a **EL CLIENTE** un derecho de acceso y uso limitado sobre una plataforma tecnológica en la nube (*Software as a Service* — SaaS y Aplicación Web Progresiva — PWA) diseñada para la gestión operativa interna de plantas purificadoras, llenaderos de agua potable y fábricas de hielo en la República Bolivariana de Venezuela.

1.2. **A qué se suscribe EL CLIENTE:** La suscripción comprende únicamente el acceso remoto a la aplicación web según el plan elegido (**Plan Básico** o **Plan Pro**), el almacenamiento aislado de su información operativa bajo arquitectura *multi-tenant*, las actualizaciones funcionales continuas del sistema y las copias de seguridad automatizadas descritas en la Cláusula Sexta. No incluye suministro de hardware, impresoras térmicas, conexión a internet ni asesoría contable o tributaria.

---

## CLÁUSULA SEGUNDA. Planes de Suscripción y Alcance Técnico

2.1. **Instalación y Puesta en Marcha:** La activación de una nueva empresa (*tenant*) requiere un pago único de instalación de **$100,00 USD** *(tarifa promocional de lanzamiento: **$50,00 USD**)*, que cubre el alta en plataforma, configuración inicial de parámetros base y habilitación de accesos.

2.2. **Planes Mensuales:** **EL CLIENTE** se suscribe bajo una de las dos modalidades vigentes, cuyos módulos se habilitan y verifican en servidor mediante políticas de seguridad:

| Modalidad | Canon Mensual | Módulos y Capacidades Incluidas |
|---|---|---|
| **Plan Básico (`base`)** | **$15,00 USD / mes** | Gestión de empresa y personal (`core`); Punto de Venta con PIN de 4 dígitos, teclas `F1`–`F9`, modo *offline*, tasa BCV diaria/manual, cobros mixtos y notas internas con QR (`pos`); control de tanques, cisterna, filtración y recetas de agua con merma (`water_inventory`); cajas registradoras con cierre ciego (`cash`); reportes y exportación CSV (`reports`). |
| **Plan Pro (`pro`)** | **$29,00 USD / mes** | Todos los módulos del Plan Básico, más: Portal público de pedidos sin contraseña `llenapp.com/<empresa>` y rastreo en vivo (`web_orders`); bandeja de pedidos, despacho Kanban, manifiesto imprimible y app móvil para repartidores (`delivery`); directorio de clientes, botellones prestados y recordatorios WhatsApp (`customers`); controles de calidad TDS/pH/cloro y mantenimiento preventivo (`quality`). |

---

## CLÁUSULA TERCERA. Tarifas, Forma de Pago, Mora y Suspensión

3.1. **Periodicidad:** El canon mensual de suscripción se paga por períodos adelantados de treinta (30) días calendario, en Dólares de los Estados Unidos de América (USD) o su equivalente en Bolívares (Bs) calculado a la tasa oficial vigente del Banco Central de Venezuela (BCV) para la fecha efectiva del pago.

3.2. **Estados de Cuenta y Suspensión:** En caso de retraso en el pago del canon mensual, la cuenta podrá pasar preventivamente a estado de aviso (**`warning`**) manteniendo la operatividad temporal. Si persiste el incumplimiento tras el período de gracia otorgado, **EL PROVEEDOR** podrá suspender temporalmente el acceso operativo (**`suspended`**) hasta la regularización del saldo, conservando íntegros los registros históricos de **EL CLIENTE** durante el plazo de retención vigente.

---

## CLÁUSULA CUARTA. Naturaleza No Fiscal del Sistema (Exclusión SENIAT)

4.1. **Sistema Administrativo No Fiscal:** **EL CLIENTE** reconoce y acepta expresamente que **LlenApp NO es un sistema de facturación fiscal**, ni sustituye máquinas fiscales, dispositivos de transmisión o imprentas autorizadas por el Servicio Nacional Integrado de Administración Aduanera y Tributaria (**SENIAT**) conforme a la Providencia Administrativa **SNAT/2011/00071** y demás normativa tributaria aplicable.

4.2. **Notas de Entrega Internas:** Los comprobantes generados en el Punto de Venta o consultables mediante código QR (`/v/<id>`) constituyen exclusivamente **Notas de Entrega internas de control operativo**, numeradas secuencialmente y con la leyenda obligatoria **`"DOCUMENTO NO FISCAL"`**.

4.3. **Responsabilidad Tributaria Exclusiva:** Toda obligación de facturación fiscal, declaración y entero de tributos (IVA, ISLR, IGTF, patentes municipales) recae de forma exclusiva sobre **EL CLIENTE**, quien libera a **EL PROVEEDOR** de cualquier responsabilidad solidaria, multa o sanción derivada del uso indebido de notas internas como documento fiscal.

---

## CLÁUSULA QUINTA. Licencia de Uso y Propiedad Intelectual

5.1. **Titularidad:** El código fuente, arquitectura de base de datos, interfaces, documentación, Manual de Marca v1.0 y el signo distintivo **`[ll]enapp` / LlenApp** son propiedad exclusiva de **EL PROVEEDOR** (en proceso de protección ante el Servicio Autónomo de la Propiedad Intelectual — **SAPI**, Clases 9 y 42 de Niza).

5.2. **Alcance de la Licencia:** Se otorga a **EL CLIENTE** una licencia de uso **no exclusiva, intransferible, no sublicenciable y revocable** mientras permanezca activa su suscripción. Queda prohibida la copia, ingeniería inversa, descompilación o comercialización a terceros del software.

5.3. **Propiedad de los Datos del Cliente:** Toda la información comercial y operativa ingresada por **EL CLIENTE** (productos, ventas, clientes, movimientos de agua) es de su exclusiva propiedad. Al finalizar la relación contractual sin saldos pendientes, **EL CLIENTE** podrá exportar sus registros en formato CSV/Excel desde los módulos correspondientes.

---

## CLÁUSULA SEXTA. Seguridad, Privacidad y Aislamiento de Datos

<!-- DIAGRAM:SECURITY -->

6.1. **Aislamiento Multi-Tenant:** La base de datos implementa políticas de *Row Level Security* (**RLS**) por identificador único de empresa (`tenant_id`) en PostgreSQL, impidiendo técnicamente el acceso cruzado entre distintas plantas suscriptoras.

6.2. **Control de Acceso y Auditoría:** El acceso se segmenta por roles (`owner`, `admin`, `seller`, `station`), con PIN de 4 dígitos por vendedor y límite de intentos fallidos. Las operaciones críticas quedan registradas en la tabla de auditoría inmutable (`audit_log`), sin posibilidad de edición o borrado por parte del personal de la planta.

6.3. **Cifrado y Respaldos:** El tráfico opera bajo cifrado HTTPS/HSTS con política estricta CSP-SHA256 y firmas HMAC-SHA256 para verificación de notas. Adicionalmente, se ejecutan respaldos automatizados diarios (03:00 a.m. hora de Venezuela) comprimidos y cifrados simétricamente con **GPG AES-256**.

---

## CLÁUSULA SÉPTIMA. Términos del Portal Público y Pagos de Consumidores

7.1. **Portal Público (`/:slug`):** En el Plan Pro, **EL CLIENTE** habilita un enlace público sin contraseña para que sus consumidores finales realicen pedidos y reporten referencias de Pago Móvil. **EL CLIENTE** actúa como responsable primario del tratamiento de los datos de sus consumidores (nombre, teléfono, dirección); **EL PROVEEDOR** actúa únicamente como encargado técnico del alojamiento.

7.2. **No Intermediación Financiera:** **LlenApp no es pasarela de pagos, entidad bancaria ni custodio de fondos.** El sistema únicamente registra referencias reportadas para verificación manual directa por parte de **EL CLIENTE** en su banco. Los mensajes hacia WhatsApp utilizan enlaces directos `wa.me` operados manualmente por el usuario.

---

## CLÁUSULA OCTAVA. Limitación de Responsabilidad Operativa y Sanitaria

8.1. **Tasa de Cambio y Modo Offline:** La sincronización diaria de la tasa BCV se ofrece como referencia informativa automatizada, pudiendo **EL CLIENTE** fijar una tasa manual antes de vender. En modo *offline*, las ventas se almacenan localmente en el navegador del dispositivo hasta su sincronización; **EL PROVEEDOR** no responde por pérdida de datos locales ocasionada por borrado de caché o falla física del equipo del operador.

8.2. **Control de Calidad y Salubridad:** El módulo de Calidad (TDS, pH, cloro y mantenimiento) es una herramienta de bitácora interna. **LlenApp no certifica la potabilidad del agua ni sustituye análisis de laboratorio o permisos sanitarios ante el MPPS/SACS**, siendo la salubridad del producto responsabilidad exclusiva de **EL CLIENTE**.

---

## CLÁUSULA NOVENA. Subprocesadores Tecnológicos

Para la prestación continua del servicio, la plataforma opera sobre infraestructura de terceros de primer nivel: **Cloudflare** (alojamiento web, DNS y seguridad perimetral), **Supabase / AWS East US** (base de datos PostgreSQL, autenticación y funciones), **GitHub Actions** (automatización de respaldos y tasa BCV), **Google Drive** (custodia de respaldos cifrados AES-256) y **Zoho Mail** (correo corporativo `@llenapp.com`).

---

## CLÁUSULA DÉCIMA. Vigencia, Terminación y Jurisdicción

El presente acuerdo rige desde la activación de la cuenta de **EL CLIENTE** y se renueva mensualmente de forma automática mientras no medie notificación de baja previa al cierre del ciclo vigente. Para todo lo no previsto, las partes se someten a la legislación vigente de la República Bolivariana de Venezuela (Código de Comercio, Código Civil y Ley de Mensajes de Datos y Firmas Electrónicas).

<!-- SIGNATURES -->
