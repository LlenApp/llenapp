# LLENAPP.md — Memoria Viva, Reglas y Bitácora del Proyecto

> **REGLA OBLIGATORIA PARA TODO AGENTE (en cualquier cuenta de Antigravity):**
> 1. Lee este archivo completo antes de modificar código, estilos, base de datos o infraestructura.
> 2. **Al terminar cada petición que cambie código, configuración, DNS, base de datos o estado del proyecto, ACTUALIZA este archivo (`LLENAPP.md`)** con lo realizado y el nuevo estado pendiente, y haz commit junto con los cambios.

---

## 1. Identidad del Producto
- **Nombre**: **LlenApp** — ERP multiempresa (multi-tenant) + Portal público de pedidos (PWA) + Consola maestra del proveedor para plantas purificadoras / embotelladoras de agua en Venezuela.
- **URLs en producción (HTTPS activo)**:
  - **App principal + Portal público**: `https://llenapp.com` y `https://www.llenapp.com`
  - **Consola maestra (Control)**: `https://control.llenapp.com`
- **Instalador Windows**: `desktop/Instalar-LlenApp-PC.ps1` (apunta a `https://llenapp.com`, crea accesos directos en Escritorio y Menú Inicio para App y POS).
- **Idioma**: Interfaz 100 % en español venezolano claro; código, identificadores, migraciones SQL y mensajes de commit en inglés.

---

## 2. Infraestructura, Cuentas y Correos Corporativos

### Cloudflare (100 % migrado a `startupllenapp@gmail.com`)
- **Cuenta**: `startupllenapp@gmail.com` (`Startupllenapp@gmail.com's Account`)
- **Account ID**: `43e9c3f40066f291a99330a010fad73c`
- **Dominio**: `llenapp.com` (registrado en Cloudflare Registrar, Zone ID: `8b6b2433948d8547cc7323e357eab99d`)
- **Proyectos Cloudflare Pages**:
  - `llenapp` (`llenapp-8xl.pages.dev`) → custom domains `llenapp.com`, `www.llenapp.com` (CNAME proxied)
  - `llenapp-control` (`llenapp-control-d2p.pages.dev`) → custom domain `control.llenapp.com` (CNAME proxied)
- **Regla anti-bloqueo**: Cloudflare se mantiene en `startupllenapp@gmail.com` (correo neutro fuera de `@llenapp.com` para evitar dependencia circular si fallara el DNS, y 100 % transferible si se vende la empresa).

### Correo Corporativo — Zoho Mail Free Forever (100 % verificado)
- **DNS verificado en Cloudflare**:
  - TXT verificación: `zoho-verification=zb42462488.zmverify.zoho.com`
  - MX: `mx.zoho.com` (10), `mx2.zoho.com` (20), `mx3.zoho.com` (50)
  - SPF: `v=spf1 include:zohomail.com ~all`
  - DKIM: `zmail._domainkey.llenapp.com` (verificado 1/1)
  - DMARC: `_dmarc.llenapp.com` (`v=DMARC1; p=quarantine; adkim=r; aspf=r; rua=mailto:alessandro@llenapp.com`)
- **Buzón principal (1 de 5 gratis, Superadmin)**: `alessandro@llenapp.com`
- **5 Alias activos enrutados a `alessandro@llenapp.com`** (con 4 buzones gratis aún disponibles para equipo/socios):
  - `admin@llenapp.com` — infraestructura SaaS / cuentas transferibles (Supabase, GitHub Org, facturación técnica)
  - `ayuda@llenapp.com` — soporte técnico a plantas clientes
  - `ventas@llenapp.com` — demos, cotizaciones y nuevos clientes
  - `pagos@llenapp.com` — comprobantes de mensualidades e instalaciones
  - `hola@llenapp.com` — contacto general en landing y redes

### Supabase (Producción)
- **Project ID**: `xoobhoqopxeeuikdvjco` (`https://xoobhoqopxeeuikdvjco.supabase.co`), proyecto renombrado a **`LlenApp`**.
- **Organización**: **`LlenApp`** (ID: `xlbakboijhrmtqxddhcv`, renombrada desde `AguaLivery`). **`startupllenapp@gmail.com` ya es Owner activo** (invitación aceptada).
- **Estado de datos**: **Base de datos limpia (`0` empresas)**. El piloto `Agualivery` fue eliminado intencionalmente (`control_delete_tenant`). **NO recrear datos demo** salvo petición explícita.

### GitHub y Respaldos en Google Drive
- **Repositorio local**: `C:\Users\DELL Latitude 7420\Desktop\LlenApp` (rama `main`; notas personales anteriores guardadas localmente en `notas-anteriores/`, ignorado en git)
- **Remote actual**: `https://github.com/LlenApp/llenapp.git` — **100 % transferido a la cuenta `LlenApp` (`startupllenapp@gmail.com`) y sincronizado** (todos los commits subidos).
- **Workflows**: `.github/workflows/ci.yml`, `bcv-rate.yml`, `backup.yml` (respaldo diario 3:00 a.m. VE cifrado con GPG AES256 y subido vía `rclone` a `gdrive:respaldos-erp/`). **Activo y probado** con `RCLONE_CONFIG` vinculado a `startupllenapp@gmail.com`.

---

## 3. Manual de Marca v1.0 ("Tinta, marfil y un solo azul") — NO ROMPER
- **Paleta única**:
  - Tinta: `#14161A`
  - Marfil: `#F5F3EC`
  - Piedra: `#B9B7AE`
  - Azul llenado (único color de acción): `#2F7DFF`
- **Prohibido**: colores arcoíris por módulo, degradados llamativos, glassmorphism, sombras oscuras pesadas, emojis como íconos.
- **Tipografía**: `Bricolage Grotesque` (títulos), `Inter` (cuerpo), `JetBrains Mono` (montos, códigos, referencias, PIN).
- **Logo (`src/components/Logo.tsx`)**: Wordmark `[ll]enapp` con `viewBox="0.7 0.7 25.6 30.6"` y `gap-[0.06em]` para kerning óptico uniforme entre los dos tubos y `enapp`. **No alterar el espaciado sin permiso.**
- **Tanques en Dashboard (`HomePage.tsx`) y Landing (`LandingPage.tsx`)**: dos tubos verticales tipo cápsula (`Agua filtrada` y `Agua cruda`).
- **Sidebar (`AppShell.tsx`)**: agrupado en `OPERACIÓN`, `PLANTA`, `DIRECCIÓN`, con pie `Con tecnología [ll]enapp`.
- **Títulos dinámicos**: `document.title` muestra `${companyName} · ... | LlenApp` en Login, AppShell y DriverPage.
- **Planes en Landing**: **Plan Básico (\$15–\$20/mes)** y **Plan Pro (\$35–\$45/mes)**.
- **Selectores (`src/components/Field.tsx`)**: `<Select>` usa un contenedor flexbox (`flex h-11 items-center justify-between`) con un único `<ChevronDown />` de Lucide y `<select className="absolute inset-0 opacity-0">` encima para corregir el desfase vertical y la doble flecha de Chromium en Windows. **Nunca revertir a `<select>` nativo visible.**

---

## 4. Arquitectura, Seguridad y Reglas Técnicas — NO ROMPER
1. **Multiempresa (RLS)**: RLS activado en TODAS las tablas, aislado por `tenant_id`. Toda lógica crítica (ventas, pagos, agua, caja, anulaciones) vive en RPCs transaccionales `security definer`.
2. **Validación estricta (`src/lib/validation.ts` + `validation.test.ts`)**:
   - Nombres: solo letras y espacios (sin dígitos ni símbolos).
   - Teléfonos venezolanos: solo dígitos, máximo 11 dígitos empezando por `0`. Convierte automáticamente `+58 412-...` o `58412...` → `0412...`.
   - **NUNCA poner `maxLength={11}` en inputs de teléfono** (truncaría `+584127558246` antes de que `sanitizeVePhone` lo convierta).
3. **"Otra zona" en Portal de Pedidos (`src/pages/public/OrderPortalPage.tsx`)**:
   - Cuando el cliente elige `"Otra zona (mi sector no aparece)"`, se envía `p_zone_id: null` y se concatena `Sector: ...` en `p_notes`.
   - **NUNCA insertar texto libre del cliente en `delivery_zones`**.
4. **Borrado inteligente y Auditoría limpia**:
   - Botones directos de papelera en Productos, Clientes y Pedidos cancelados (política RLS `orders_delete_cancelled`).
   - `AuditPage.tsx` filtra por `tenants.settings.audit_reset_at` (actualizado por `reset_tenant` en Control), garantizando que una planta entregada en cero arranque con 0 eventos en Auditoría.
5. **Edge Functions desplegadas en Supabase**:
   - `control` (v3: CORS estricto `control.llenapp.com` y `llenapp-control.pages.dev`, rate-limit por IP 8 fallos/5 min, `audit_reset_at` en `reset_tenant`).
   - `report-payment` (v3: parseo decimal seguro `1.50` != `150`, CORS estricto `llenapp.com`, `www.llenapp.com`, `*.llenapp.pages.dev`).
   - `create-staff` (v4: CORS estricto).
   - `sync-bcv` (v2: CORS estricto).
   - `onboard-tenant` (v2) y `add-owner` (v2): neutralizadas a `HTTP 410 Gone`.
6. **Migraciones SQL recientes aplicadas en producción**:
   - `20261129010000_quality_voids_and_db_health.sql` (anulación de controles de calidad + `control_db_health`).
   - `20261129020000_security_indexes_and_delete_orders.sql` (25 índices de claves foráneas + política `orders_delete_cancelled`).
7. **Cabeceras de seguridad (`public/_headers`) y SPA**:
   - HSTS + CSP estricta con los 3 hashes SHA-256 exactos de los scripts inline pre-paint de tema oscuro (`index.html` y `control/index.html`):
     - `'sha256-WUQ8NgFaFPC9y0NaUaL1Y8dr6ebDz7TMBbdx1lhz1Bw='`
     - `'sha256-JlvsLMiWyYsRfNCCHmXJl5VjR/HfBW8G/w8jbnkDA+U='`
     - `'sha256-A8mEKhS++6moPbglMF7dcqaqsOzgj72q4cG5Ek0mrPw='`
   - Más `https://static.cloudflareinsights.com` (`script-src`) y `https://cloudflareinsights.com` (`connect-src`) para Cloudflare Web Analytics.
   - Si editas scripts inline en `index.html` o `control/index.html`, recalcula los hashes SHA-256 en `public/_headers`.
   - **NO crear `_redirects`** en Cloudflare Pages (`public/assets/404.html` maneja el enrutamiento SPA nativo).
   - Al subir por Direct Upload API a Cloudflare Pages, adjuntar siempre `_headers` en el FormData del deployment.

---

## 5. Entorno Windows / PowerShell 5.1 del Usuario
- PowerShell 5.1 **no soporta `&&`**. Encadenar con `; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }`.
- Anteponer Node y Git al `PATH` en cada comando de terminal:
  ```powershell
  $env:Path = "$env:LOCALAPPDATA\Programs\nodejs;C:\Users\DELL Latitude 7420\AppData\Local\Microsoft\WinGet\Packages\Git.MinGit_Microsoft.Winget.Source_8wekyb3d8bbwe\cmd;$env:Path"
  ```
- Usar `npm.cmd` (no `npm`):
  - Build app principal: `npm.cmd run build` → `dist/`
  - Build Control: `npm.cmd run build:control` → `dist-control/`
  - Tests: `npm.cmd run test`

---

## 6. Bitácora de Cambios Realizados y Pendientes

### Completado
- **UI & Marca v1.0**: Renovación completa de Landing, Login, AppShell, Dashboard (tubos verticales), Portal de pedidos (chips, stepper, "Otra zona", dock flotante), Track, Nota pública, Repartidor y Control (`Empresas` + `Base de datos`).
- **Correcciones críticas**: `<Select>` pixel-centered en Windows Chromium, sanitización de teléfonos VE (`+58412...` → `0412...`), borrado directo en Productos/Clientes/Pedidos cancelados, filtro `audit_reset_at` en Auditoría, y corrección de cabeceras/márgenes seguros en PWA escritorio y móvil (eliminado `window-controls-overlay` en `public/manifest.webmanifest` que solapaba controles de ventana sobre botones superiores, caché SW actualizado a `llenapp-shell-v4`, utilidad `.safe-top` con `safe-area-inset-top`/`titlebar-area-height` y respiro horizontal `px-5` / bottom-nav `inset-x-3 bottom-3` en Landing, AppShell, POS, Reparto, Login, Portal y Control).
- **Seguridad & Backend**: 25 índices FK, RLS `orders_delete_cancelled`, CORS estricto en 4 Edge Functions, rate-limit en `control`, fix decimal en `report-payment`, `410 Gone` en funciones legacy, HSTS + CSP estricta en `public/_headers`.
- **Limpieza**: Eliminación completa del tenant demo `Agualivery` (BD en `0` registros).
- **Producción en `startupllenapp@gmail.com`**:
  - Dominio `llenapp.com`, `www.llenapp.com` y `control.llenapp.com` en vivo con HTTPS en Cloudflare Pages + DNS.
  - Instalador Windows y Control actualizados a `https://llenapp.com`.
  - Zoho Mail Free Forever configurado y verificado (`MX`, `SPF`, `DKIM`, `DMARC`) con `alessandro@llenapp.com` + 5 alias (`admin@`, `ayuda@`, `ventas@`, `pagos@`, `hola@`).

- **Identidad y cuentas limpiadas**:
  - Repo GitHub renombrado de `agua-erp` a `https://github.com/IamDalesso/llenapp.git` y sincronizado (`git push`).
  - Organización Supabase renombrada de `AguaLivery` a **`LlenApp`**, proyecto renombrado de `AGUALIVERY ERP` a **`LlenApp`**, y `startupllenapp@gmail.com` invitado como **Owner**.

- **SEO e Indexación**: `public/robots.txt`, `public/sitemap.xml` y metadatos `canonical`, `robots`, Open Graph (`es_VE`) y Twitter Card en `index.html` (sin alterar los 3 hashes SHA-256 del CSP). Desplegado en producción (`llenapp.com` y `control.llenapp.com` con `_headers`). Verificado en Google Search Console (`google-site-verification=...` en DNS Cloudflare) con `https://llenapp.com/sitemap.xml` enviado.
- **Respaldos en Google Drive**: `rclone` (`gdrive:respaldos-erp/`) re-vinculado a `startupllenapp@gmail.com`, secreto `RCLONE_CONFIG` actualizado en `github.com/LlenApp/llenapp` y prueba manual de `backup.yml` exitosa (`backup-2026-11-29_1901.tar.gz.gpg` en Drive).
- **Documentación y marca**:
  - Manual de uso oficial **Versión 1.0** generado en PDF (diseño Manual de Marca v1.0, 14 páginas, sin pendientes): `docs/Manual-de-uso-LlenApp-v1.0.pdf` (y copia en `Downloads`).
  - Wallpapers empresariales 16:9 (`1920×1080`) en Oscuro/Claro y wallpapers iPhone 16 Plus (`1290×2796`) con patrón monograma `[ll]`, en `Downloads`.
  - Flyers de Instagram (Post 4:5 y Story 9:16) en HTML/PNG, versión editorial en Figma (`UWErPWpEUd6SnRKnV1s6e7`) y versión en Canva (`DAHcP7WandI`).
  - Mockups de chemise/polo empresarial (frente y espalda) en 5 ediciones (Negro clásico, Marfil Ejecutivo, Azul Tech, Stealth Fundador) sobre fondo oscuro con patrón `[ll]`, en `Downloads`.
  - Visual 2K (`2560×1440`) del ecosistema de 4 portales (Landing, Acceso, Control Empresas, Control Base de datos) en `Downloads/LlenApp-Ecosistema-4-Portales-2K-2560x1440.png`.

### Pendientes Inmediatos (próxima sesión)
1. **Paquete Legal (en Claude Sonnet)**: Subir `LLENAPP.md` a Claude para redactar el borrador de Términos y Condiciones + Contrato de Suscripción SaaS + Política de Privacidad (adaptado a Venezuela).
2. **Confirmar indexación en Google (24–72 h)**: Verificar `site:llenapp.com` en Google y revisar en Search Console que `sitemap.xml` pase a estado **Correcto**.
3. **Opcional**: Dar de alta la primera planta cliente real desde `https://control.llenapp.com`.

---

## 7. Contexto Comercial y Legal (para Claude Sonnet / Documentación)
> Esta sección resume los hechos del producto para redactar contratos SaaS, términos de uso, políticas de privacidad y manuales de usuario sin inventar funciones inexistentes.

- **Naturaleza del servicio**: Software como Servicio (SaaS) web y PWA instalable en PC/móvil para gestión operativa interna de plantas purificadoras y embotelladoras de agua en Venezuela.
- **Cláusula crítica (SENIAT / Venezuela)**: **LlenApp es un sistema administrativo y operativo NO FISCAL.** Todas las notas de entrega llevan numeración interna, código QR de verificación (`/v/[id]` firmado con HMAC) y leyenda explícita **"Documento no fiscal"**. No emite facturas fiscales ni sustituye máquinas fiscales o imprentas digitales autorizadas por el SENIAT.
- **Planes comerciales definidos en `llenapp.com`**:
  - **Plan Básico (\$15–\$20/mes + tarifa de instalación inicial)**: POS rápido en planta con PIN de 4 dígitos por vendedor, inventario de tanques (agua cruda y filtrada) con recetas (BOM), tasa BCV automática/manual, pagos mixtos (Punto, Pago Móvil, Efectivo Bs/USD, USDT), turnos y cierres de caja, notas de entrega con QR y reportes básicos.
  - **Plan Pro (\$35–\$45/mes + tarifa de instalación inicial)**: Todo lo del Plan Básico + Portal público de pedidos web (PWA) para clientes finales con selección de zonas y método de pago, despacho/delivery Kanban, vista dedicada para repartidores, directorio de clientes con recordatorio de recompra, controles de calidad sanitaria y mantenimiento, y auditoría de acciones.
- **Aislamiento y propiedad de los datos**:
  - Cada planta cliente opera en un espacio lógico aislado mediante PostgreSQL Row Level Security (`tenant_id` obligatorio en todas las tablas); ninguna planta puede leer ni modificar datos de otra.
  - Los datos comerciales (productos, ventas, clientes finales, movimientos de agua) pertenecen a la planta cliente. LlenApp realiza respaldos diarios cifrados (AES-256) y soporta exportación CSV.
  - Datos personales tratados en el portal público de pedidos: nombre, teléfono venezolano y dirección/referencia de entrega del cliente final (usados exclusivamente para procesar y entregar el pedido de la planta correspondiente).
- **Licenciamiento y suspensión**:
  - Controlado desde la consola maestra (`control.llenapp.com`) con estados de licencia (`active`, `warning`, `suspended`), fecha de vencimiento y activación modular. La falta de pago permite suspender el acceso operativo sin borrar los datos históricos del cliente durante el período de gracia.
- **Limitaciones operativas**:
  - El funcionamiento en línea y la sincronización en tiempo real dependen de la conexión a internet y suministro eléctrico de la planta cliente (sin perjuicio del caché local PWA).
  - La integración con WhatsApp utiliza exclusivamente enlaces oficiales `wa.me` con plantillas editables (no usa bots no oficiales ni scraping).
- **Canales oficiales de contacto (ya activos en Zoho Mail)**:
  - Soporte técnico: `ayuda@llenapp.com`
  - Ventas y demos: `ventas@llenapp.com`
  - Pagos y suscripciones: `pagos@llenapp.com`
  - Contacto general: `hola@llenapp.com`
  - Administración / infraestructura: `admin@llenapp.com`
  - Fundador: `alessandro@llenapp.com`
- **Etapa societaria actual**: Proyecto en fase de lanzamiento por persona natural / firma en proceso de constitución jurídica (posterior registro mercantil, RIF jurídico y registro de marca **LlenApp** ante el **SAPI** en Venezuela). Los documentos generados servirán como borrador estructurado para validación posterior con abogado/notaría.

