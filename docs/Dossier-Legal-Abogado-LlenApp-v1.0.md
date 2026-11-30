# Dossier Técnico–Comercial para Asesoría Legal — LlenApp v1.0

**Propósito del documento:** Proveer al abogado asesor todos los hechos técnicos, comerciales, operativos, de seguridad y de responsabilidad civil/tributaria de **LlenApp**, con el fin de redactar el paquete legal completo (Contrato SaaS B2B, Términos y Condiciones, Política de Privacidad, Aviso No Fiscal y estrategia de registro ante el SAPI).

**Fecha de emisión:** 29 de noviembre de 2026  
**Titular / Contacto principal:** `alessandro@llenapp.com` · `admin@llenapp.com`  
**Dominios en producción:** `https://llenapp.com` (App + Portal Público + Panel) y `https://control.llenapp.com` (Consola Maestra)

---

## 1. Resumen Ejecutivo del Producto

**LlenApp** es una plataforma de software como servicio (**SaaS**) web y aplicación web progresiva (**PWA**), multiempresa (*multi-tenant*), diseñada específicamente para plantas purificadoras, llenaderos de agua potable y fábricas de hielo en la República Bolivariana de Venezuela.

- **Etapa societaria actual:** Lanzamiento comercial por persona natural previo a constitución de compañía anónima / S.A. y registro formal de marca ante el SAPI.
- **Modelo de entrega:** Acceso 100% web/PWA sin instalación de servidores locales en la planta; incluye instalador de accesos directos para Windows (`Instalar-LlenApp-PC.ps1`).
- **Relación contractual:** B2B entre el proveedor de LlenApp y cada planta cliente (*tenant*), además de una interfaz pública de pedidos sin contraseña (`https://llenapp.com/<slug-empresa>`) utilizada por los consumidores finales de cada planta.

---

## 2. Estructura Comercial, Planes y Licenciamiento

### 2.1 Tarifas Vigentes (en USD referencial)
| Concepto | Monto | Naturaleza |
|---|---|---|
| **Instalación y puesta en marcha** | **$100 USD** *(tarifa promocional de lanzamiento: **$50 USD**)* | Pago único por alta, configuración inicial y capacitación básica |
| **Plan Básico** | **$15 USD / mes** | Suscripción mensual recurrente |
| **Plan Pro** | **$29 USD / mes** | Suscripción mensual recurrente |

> *Nota para el contrato:* Establecer claramente si la mensualidad se paga por adelantado dentro de los primeros días de cada período de 30 días, en USD o su equivalente en Bolívares (Bs) a la tasa oficial vigente del Banco Central de Venezuela (BCV), y el período de gracia antes de pasar de estado `active` a `warning` y posteriormente `suspended`.

### 2.2 Módulos Técnicos Incluidos por Plan
La habilitación de funcionalidades se controla tanto en la interfaz como en la base de datos mediante políticas de seguridad (*RLS*):

- **Plan Básico (`tier = 'base'`) — Operación en planta:**
  - `core`: Gestión de empresa, RIF, datos de contacto, personal y auditoría.
  - `pos`: Punto de Venta con PIN de 4 dígitos por vendedor, atajos de teclado `F1`–`F9`, modo *offline* con cola de sincronización, tasa BCV diaria/manual, cobros mixtos (Efectivo $, Efectivo Bs, Pago Móvil, USDT), cálculo de vuelto y notas de entrega internas con QR.
  - `water_inventory`: Control de tanques de agua cruda y filtrada, cisterna, trasvases, producción y recetas de descuento de litros (BOM) con merma.
  - `cash`: Cajas registradoras, apertura/cierre ciego de turnos y movimientos de caja.
  - `reports`: Reportes de ventas por fecha, forma de pago, producto y vendedor con exportación CSV/Excel.
- **Plan Pro (`tier = 'pro'`) — Planta + Domicilio + Clientes + Calidad:**
  - Todo lo incluido en el Plan Básico.
  - `web_orders`: Portal público de pedidos (`https://llenapp.com/<empresa>`), seguimiento en vivo sin contraseña (`/pedido/<id>`) y reporte de comprobante de Pago Móvil.
  - `delivery`: Bandeja de pedidos, tablero Kanban de despacho, manifiesto de ruta imprimible y vista móvil dedicada para repartidores (`/reparto`).
  - `customers`: Base de datos de clientes, control de botellones prestados en calle y recordatorios de recompra vía WhatsApp (`wa.me`).
  - `quality`: Registro de controles fisicoquímicos (TDS en ppm, pH, cloro libre en ppm) y calendario de mantenimiento preventivo.

### 2.3 Estados de Cuenta y Suspensión
Desde la consola maestra (`control.llenapp.com`), el proveedor puede gestionar el estado de cada empresa cliente:
- **`active`**: Operación normal.
- **`warning`**: Aviso preventivo de pago pendiente (la planta sigue operando).
- **`suspended`**: Suspensión temporal de acceso por falta de pago o incumplimiento contractual (los datos históricos permanecen íntegros y respaldados durante el plazo de retención que fije el contrato).

---

## 3. Naturaleza NO FISCAL del Sistema (Blindaje Tributario / SENIAT)

**Este es un punto crítico que debe quedar blindado de forma expresa e inequívoca en el Contrato SaaS, los Términos y Condiciones y las Notas de Entrega:**

1. **LlenApp NO es un sistema de facturación fiscal.** No sustituye máquinas fiscales, dispositivos de transmisión ni imprentas autorizadas por el SENIAT conforme a la normativa tributaria venezolana vigente (Providencia Administrativa SNAT/2011/00071 y normas conexas sobre facturación digital).
2. **Documento emitido:** El sistema genera exclusivamente **Notas de Entrega internas de control operativo** numeradas secuencialmente, con código QR de verificación interna (`/v/<id>?s=<firma-hmac>`) y la leyenda obligatoria impresa en pantalla y en papel: **`"DOCUMENTO NO FISCAL"`**.
3. **Responsabilidad tributaria exclusiva del cliente:** El cliente (planta purificadora) es el único responsable de emitir sus facturas fiscales por los medios legales autorizados, declarar sus impuestos (IVA, ISLR, IGTF, tasas municipales) y cumplir con los deberes formales ante el SENIAT. LlenApp no asume responsabilidad solidaria ni subsidiaria por multas, cierres o sanciones derivadas del uso indebido de notas internas como sustituto de factura fiscal.

---

## 4. Arquitectura de Datos, Privacidad y Seguridad

<!-- DIAGRAM:SECURITY -->

Para la redacción de la **Política de Privacidad** y la cláusula de **Tratamiento y Confidencialidad de Datos**:

1. **Aislamiento Multi-Tenant (RLS):** Cada empresa opera bajo un identificador único (`tenant_id`). Todas las tablas operativas en PostgreSQL (Supabase) aplican *Row Level Security (RLS)* en el servidor, impidiendo técnicamente que una planta consulte, modifique o elimine registros de otra planta.
2. **Control de Acceso y Roles:**
   - `owner` (Dueño) y `admin` (Administrador): Acceso al panel administrativo, configuración, reportes y auditoría.
   - `seller` (Vendedor / Repartidor): Acceso al POS y/o vista de reparto.
   - `station` (Estación / Laptop): Sesión de mostrador bloqueada por PIN de 4 dígitos por vendedor con límite de intentos fallidos (`pos_unlock`).
3. **Auditoría Inmutable:** La tabla `audit_log` registra mediante *triggers* de base de datos las inserciones, actualizaciones y eliminaciones relevantes junto con el usuario actor y marca de tiempo. Ningún usuario de la planta puede editar ni borrar registros de auditoría.
4. **Seguridad de Transporte y Navegador:**
   - Tráfico cifrado HTTPS con `Strict-Transport-Security` (HSTS), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` y **Content Security Policy (CSP)** estricta con hashes SHA-256 en Cloudflare Pages.
   - Firmas criptográficas HMAC-SHA256 para verificación pública de notas de entrega (`/v/<id>`) y autenticación de la consola de control.
5. **Respaldos y Continuidad:**
   - Copias de seguridad automáticas diarias (03:00 a.m. hora de Venezuela) de roles, esquema y datos, comprimidas y cifradas simétricamente con **GPG AES-256** antes de almacenarse en la nube de respaldo.
6. **Datos Personales Recopilados:**
   - **Del cliente B2B (planta):** Nombre comercial, razón social, RIF, dirección, teléfono, correo electrónico de usuarios/administradores.
   - **De consumidores finales (Plan Pro):** Nombre, teléfono venezolano, dirección de entrega y referencia de pago móvil suministrados voluntariamente al realizar un pedido en `llenapp.com/<empresa>`. El responsable primario frente al consumidor final sobre el uso comercial de esos datos para despacho es la planta cliente; LlenApp actúa como encargado técnico del tratamiento/alojamiento.

---

## 5. Propiedad Intelectual y Marca

1. **Titularidad de LlenApp:** El código fuente, diseño visual (Manual de Marca v1.0, paleta obsidiana `#0B0F19` / `#111622` y Azul `#2F7DFF`), base de datos, estructura de APIs, documentación y el signo distintivo **`[ll]enapp` / LlenApp** son propiedad exclusiva de su creador/titular.
2. **Licencia de Uso:** Se otorga al cliente una licencia de uso **no exclusiva, intransferible, limitada al territorio/empresa contratada y revocable** por incumplimiento de pago o uso abusivo. Queda prohibida la descompilación, ingeniería inversa, copia de interfaz, sublicenciamiento o reventa del software.
3. **Propiedad de los Datos del Cliente:** Toda la información comercial ingresada por la planta (catálogo, clientes, ventas, movimientos de agua) pertenece exclusivamente a la planta cliente. En caso de terminación del contrato sin deuda pendiente, el cliente puede exportar sus registros en formato CSV/Excel desde los módulos de Reportes, Clientes y Caja.

---

## 6. Limitación de Responsabilidad Operativa, Tasa BCV, Pagos y Salud

El contrato debe delimitar expresamente cuatro riesgos propios del rubro en Venezuela:

1. **Tasa de Cambio (BCV):** LlenApp consulta diariamente fuentes públicas de referencia oficial (BCV) y permite además fijación manual por el dueño. El uso de la tasa aplicada a cada venta y la verificación final de precios antes de cobrar es responsabilidad exclusiva del cliente.
2. **Modo Offline:** El POS permite registrar ventas sin conexión a internet guardándolas localmente en el navegador del dispositivo hasta sincronizar. LlenApp no responde por pérdida de datos causada por borrado de caché del navegador, daño físico del equipo o falta de sincronización prolongada por parte del operador.
3. **Pagos y WhatsApp (No Intermediación Financiera):** LlenApp **no es pasarela de pagos, banco ni custodio de fondos**. El módulo de Pago Móvil solo almacena la referencia reportada para que la planta la verifique manualmente contra su banco. Los mensajes de cobranza o seguimiento se envían mediante enlaces `wa.me` desde el propio WhatsApp del usuario (sin bots automatizados).
4. **Calidad del Agua y Permisología Sanitaria:** El módulo de Calidad registra mediciones manuales de TDS, pH y cloro, y recuerda mantenimientos preventivos. **LlenApp no certifica la potabilidad del agua ni sustituye análisis de laboratorio o permisos sanitarios (MPPS / SACS / Contraloría Sanitaria).** Toda responsabilidad sobre la salubridad del producto entregado recae en la planta cliente.

---

## 7. Subprocesadores e Infraestructura Tecnológica

Para transparencia en la Política de Privacidad y anexos técnicos:
- **Cloudflare Pages & DNS** (alojamiento estático global, TLS, WAF/headers de seguridad).
- **Supabase (AWS East US)** (base de datos PostgreSQL, autenticación, Edge Functions y RLS).
- **GitHub Actions** (automatización de sincronización BCV y generación de respaldos cifrados).
- **Google Drive** (almacenamiento cifrado AES-256 de respaldos diarios).
- **Zoho Mail** (correo corporativo transaccional/soporte bajo `@llenapp.com`).

---

## 8. Matriz de Cláusulas y Entregables Requeridos al Abogado

| Documento a redactar | Cláusulas críticas que debe contener | Base técnica verificada |
|---|---|---|
| **1. Contrato SaaS B2B** | Licencia revocable, pago mensual adelantado (\$15 / \$29), instalación (\$100 / \$50 lanzamiento), mora (`warning` → `suspended`), exportación de datos al cierre | `tenants.tier`, `ControlApp`, CSV export |
| **2. Aviso No Fiscal** | Exclusión expresa de facturación SENIAT (Providencia SNAT/2011/00071); notas internas con leyenda `"DOCUMENTO NO FISCAL"` | `DeliveryNote.tsx`, `/v/:saleId` |
| **3. Términos Portal Público** | Uso sin registro en `/:slug`, veracidad de datos del consumidor, no intermediación financiera en Pago Móvil | `OrderPortalPage.tsx`, `PayOrderCard.tsx` |
| **4. Política de Privacidad** | Planta cliente = Responsable del tratamiento; LlenApp = Encargado técnico; aislamiento RLS, cifrado TLS/AES-256 | PostgreSQL RLS `tenant_id`, `backup.yml` |
| **5. Propiedad Intelectual** | Reserva total de código, marca `[ll]enapp` y diseño; solicitud ante SAPI (Clases 9 y 42 de Niza) y ruta a C.A./S.A. | `Logo.tsx`, Manual de Marca v1.0 |
