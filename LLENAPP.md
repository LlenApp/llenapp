# LLENAPP.md — Memoria Viva y Reglas del Proyecto

> **REGLA OBLIGATORIA**: Lee este archivo antes de editar código, estilos, BD o infraestructura. Actualízalo y commitéalo al terminar cada cambio.

---

## 1. Producto y Producción
- **LlenApp**: ERP multiempresa (multi-tenant) + Portal público de pedidos (PWA) + Consola maestra para plantas purificadoras/embotelladoras en Venezuela. Idioma UI: español venezolano; código/SQL/commits: inglés.
- **URLs en vivo**: `https://llenapp.com` (`www.llenapp.com`) · `https://control.llenapp.com`
- **Instalador Windows**: `desktop/Instalar-LlenApp-PC.ps1` (accesos directos App + POS).
- **Activos de marca y documentación**: `marca/logos/` (isotipos SVG + avatares RRSS `1080×1080`), `marca/flyers-rrss/`, `marca/recursos/` (wallpapers, chemises, visual 2K). Manual de uso: `docs/Manual-de-uso-LlenApp-v1.0.md` + `.pdf`. Dossier legal para abogado: `docs/Dossier-Legal-Abogado-LlenApp-v1.0.md` + `.pdf`.

---

## 2. Cuentas e Infraestructura
- **Cloudflare (`startupllenapp@gmail.com`)**: Account `43e9c3f40066f291a99330a010fad73c` · Dominio `llenapp.com` (Zone `8b6b2433948d8547cc7323e357eab99d`) · Pages: `llenapp` (`llenapp-8xl.pages.dev`) y `llenapp-control` (`llenapp-control-d2p.pages.dev`).
- **Zoho Mail Free Forever**: DNS verificado (`MX`, `SPF`, `DKIM`, `DMARC`). Principal: `alessandro@llenapp.com` + alias `admin@`, `ayuda@`, `ventas@`, `pagos@`, `hola@`.
- **Supabase (`LlenApp`)**: Org `xlbakboijhrmtqxddhcv` · Proyecto `xoobhoqopxeeuikdvjco` (`https://xoobhoqopxeeuikdvjco.supabase.co`). **Única empresa: `demo1` = demo de ventas** (pedida por el dueño el 2026-12-02; borrarla desde Control cuando ya no sirva). NO crear otros datos demo salvo petición explícita.
- **GitHub & Backups**: `https://github.com/LlenApp/llenapp.git` (`main`). Workflows: `ci.yml`, `bcv-rate.yml`, `backup.yml` (diario 3:00 a.m. VE, cifrado AES-256 → `gdrive:respaldos-erp/`, activo con `startupllenapp@gmail.com`).
- **SEO**: `public/robots.txt`, `public/sitemap.xml`, meta OG/canonical en `index.html`, verificado en Google Search Console (`google-site-verification` DNS TXT).

---

## 3. Reglas — NO ROMPER
1. **Manual de Marca v1.0 ("Tinta, marfil y un solo azul")**: Tinta `#14161A`, Marfil `#F5F3EC`, Piedra `#B9B7AE`, Azul llenado `#2F7DFF` (único color de acción). Cero arcoíris por módulo, cero gradientes llamativos, cero glassmorphism o sombras oscuras pesadas. Tipografía: `Bricolage Grotesque` (800), `Inter`, `JetBrains Mono`.
2. **Logo (`src/components/Logo.tsx`)**: Wordmark `[ll]enapp` con `viewBox="0.7 0.7 25.6 30.6"` y `gap-[0.06em]`. No alterar espaciado sin permiso.
3. **Selectores (`src/components/Field.tsx`)**: Mantener `<Select>` custom (`flex h-11 items-center justify-between` + `<select className="absolute inset-0 opacity-0">`); nunca revertir a `<select>` nativo visible.
4. **Teléfonos VE (`src/lib/validation.ts`)**: `sanitizeVePhone` convierte `+58 412...` / `58412...` → `0412...`. **NUNCA** poner `maxLength={11}` en inputs de teléfono.
5. **"Otra zona" (`OrderPortalPage.tsx`)**: Enviar `p_zone_id: null` y concatenar `Sector: ...` en `p_notes`; **nunca** insertar texto libre en `delivery_zones`.
6. **Seguridad y RLS**: RLS por `tenant_id` en todas las tablas; lógica crítica en RPCs `security definer`; `AuditPage` filtra por `tenants.settings.audit_reset_at`. Edge Functions activas: `control` (v3), `report-payment` (v3), `create-staff` (v4), `sync-bcv` (v2); `onboard-tenant` y `add-owner` en `410 Gone`.
7. **CSP y PWA (`public/_headers`, `public/manifest.webmanifest`)**:
   - Hashes SHA-256 inline de `index.html` y `control/index.html`: `'sha256-WUQ8NgFaFPC9y0NaUaL1Y8dr6ebDz7TMBbdx1lhz1Bw='`, `'sha256-JlvsLMiWyYsRfNCCHmXJl5VjR/HfBW8G/w8jbnkDA+U='`, `'sha256-A8mEKhS++6moPbglMF7dcqaqsOzgj72q4cG5Ek0mrPw='` (+ Cloudflare Web Analytics). Si editas scripts inline, recalcula los hashes.
   - Sin `_redirects` (`public/assets/404.html` maneja SPA). Adjuntar siempre `_headers` en Direct Upload a Pages.
   - Mantener `display: "standalone"` (sin `window-controls-overlay`) y `.safe-top` en cabeceras.
8. **Entorno Windows / PowerShell 5.1**: No soporta `&&` (usar `; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }`). Anteponer Node y Git al `PATH` y usar `npm.cmd run test` / `build` / `build:control`.

---

## 4. Contexto Comercial y Legal (para Claude Sonnet)
- **Producto**: SaaS web/PWA no fiscal (**LlenApp NO emite facturas fiscales ni sustituye máquinas fiscales/imprentas SENIAT**; notas internas con QR `/v/[id]` HMAC y leyenda `"Documento no fiscal"`).
- **Planes verificados en código (`tier = 'base'` y `tier = 'pro'`)**:
  - **Básico (\$15/mes + instalación única \$100 / \$50 lanzamiento)**: `core`, `pos` (PIN, F1–F9, offline, tasa BCV, cobros mixtos, Pago móvil, notas QR), `water_inventory` (tanques, cisterna, hielo, recetas BOM), `cash` (turnos, cierre ciego), `reports` (CSV/Excel).
  - **Pro (\$29/mes + instalación única \$100 / \$50 lanzamiento)**: Todo Básico + `web_orders` (portal `/:slug`, rastreo, QR), `delivery` (pedidos, despacho Kanban, manifiesto, app chofer), `customers` (directorio, botellones, recompra WhatsApp `wa.me`), `quality` (TDS/pH/cloro y mantenimiento).
- **Datos y Licencia**: Aislamiento por `tenant_id` (RLS); datos propiedad de la planta cliente; respaldos diarios AES-256. Estados en `control.llenapp.com`: `active`, `warning`, `suspended`. Etapa actual: lanzamiento por persona natural previo a registro mercantil/SAPI.

---

## 5. Bitácora y Pendientes

### Hecho recientemente
- **Producción & Cuentas**: Dominio `llenapp.com` + `control.llenapp.com`, Zoho Mail, Supabase `LlenApp` (BD limpia `0` empresas), GitHub `LlenApp/llenapp`, respaldos diarios `rclone` en `startupllenapp@gmail.com` probados (`backup-2026-11-29_1901.tar.gz.gpg`).
- **UI & PWA (v1.00)**: Paleta obsidiana (`#0B0F19` / `#111622`) + Azul `#2F7DFF`, `LandingPage` con visor interactivo (`Tanques / POS / Portal` + BCV en vivo), Planes (`$15` / `$29` + `$50` lanzamiento), CTAs directos a WhatsApp (`wa.me/584127558246`), FAQ, `ControlApp` Master–Detail + Salud 0–100 + enlaces directos, `AppShell` sidebar colapsable + `Pasar a Plan Pro`, `HomePage` gráfica 7d, `ProductsPage` (fix `product_recipes` update vs insert + botón `Desarchivar` + `Etiqueta (presentación)`), `DeliverySettings` (fix `message_templates` update vs insert para evitar `42501`), `OrdersPage` + `DispatchPage` + resto del Panel unificados en un solo chunk (`src/pages/panel/bundle.ts` + `page()` resiliente ante reloads), offline POS reforzado (`AppPrefetch` al iniciar sesión + caché local de turno/caja en `offlinePos.ts`/`ShiftControls.tsx` + reintento cada 20s/focus + alerta `beforeunload`), formularios limpios sin textos explicativos redundantes, bloqueo global de clic derecho con menú `Copiar / Pegar` exclusivo en campos editables (`ContextMenuGuard`), `PinLock` pulido a v1.00, `.safe-top` y `sw.js` `v6`.
- **SEO**: `robots.txt`, `sitemap.xml`, OG/canonical y verificación Google Search Console.
- **CI / Tests BD**: Corregidos permisos de fixture en `01_core_rls.test.sql` (`grant ... to authenticated, service_role` en `ids`) y `08_smart_delete.test.sql` (`pg_temp.logout()` en tanques de prueba + ejecución previa de `control_reset_tenant` antes de verificar estado post-reset).
- **Documentación profesional (v1.00)**: Redactados y maquetados con tipografías reales (`Bricolage Grotesque`, `Inter`, `JetBrains Mono`) y portada Marfil `#F5F3EC` limpia: `Dossier-Legal-Abogado-LlenApp-v1.0.md/.pdf` (5 págs. en monocromo Tinta/Piedra sin colores, Acuerdo de Suscripción SaaS de 10 Cláusulas orientado exclusivamente al cliente — sin referencias internas a `control.llenapp` ni al Manual de Marca — con bloque de firmas junto a **Adrián Alessandro**, CEO de LlenApp) y `Manual-de-uso-LlenApp-v1.0.md/.pdf` (7 págs. con esquema `F1–F9` POS y flujo Plan Pro).

### Plan de corrección por etapas (análisis 2026-12-01; una etapa por vez)
- **Regla de publicación**: SIEMPRE un respaldo verificado antes de tocar producción (`gh workflow run backup.yml`, esperar verde). Cada etapa va en su rama + PR; se une con CI en verde; luego migraciones (registradas con su versión en `supabase_migrations.schema_migrations`) → Edge Functions → web.
- **Etapa 1 — Servidor**: PUBLICADA 2026-12-02 (PR #1 unido a `main`; respaldo previo `backup-2026-12-02_0450.tar.gz.gpg`; migraciones `20261129020000` + `20261201000000` aplicadas; `control` v5 con `p_enabled`). Contenido: personal aislado entre empresas; RPC auditada `delete_cancelled_order`; reset deja `settings` limpio; `backup.yml` estricto con comprobantes; prueba `scripts/edge-contract.test.mjs`. Web publicada 2026-12-02 junto con la etapa 2.
- **Demo `demo1` → "Agua Cristalina (demo)"** (`llenapp.com/demo1`, 2026-12-02, guion `supabase/demo/demo1_showcase.sql`): 7 días de ventas (~180) con turnos cerrados (uno con −$1), turno de hoy abierto, 14 clientes ficticios (teléfonos `0412000xxxx`), 6 pedidos en todos los estados + 1 pago reportado por revisar, pagos móviles del último día por verificar, 3 tanques, controles de calidad y mantenimiento. Vendedores solo-PIN: **Luis Pérez `2580`** (reparte) y **Ana Rodríguez `3691`**. Tasas manuales del 24 al 26/11 solo en esta empresa (no hay BCV guardado antes del 27/11).
- **Producción (2026-12-02)**: siguen publicadas `onboard-tenant` y `add-owner` (confirmar que respondan 410 antes de borrarlas). Supabase CLI local sin sesión: migraciones y funciones se aplican con el conector Supabase. **Publicar la web** (Pages es Direct Upload, sin Git; `wrangler` con sesión OAuth de `startupllenapp@gmail.com` en este equipo): `npm.cmd run build; npm.cmd run build:control`, luego `npx.cmd wrangler@4 pages deploy dist --project-name llenapp --branch main` y `npx.cmd wrangler@4 pages deploy dist-control --project-name llenapp-control --branch main`. Publicación automática desde GitHub: pendiente de un token `CLOUDFLARE_API_TOKEN` que debe crear el dueño.
- **Etapa 2 — POS offline**: PUBLICADA en base de datos 2026-12-02 (PR #2 unido; respaldo previo `backup-2026-12-02_0454.tar.gz.gpg`; migración `20261202000000` aplicada). Web publicada 2026-12-02 (respaldo previo `backup-2026-12-02_0745.tar.gz.gpg`; `llenapp.com` y `control.llenapp.com` verificados con el build nuevo y CSP activa). RPC `sync_offline_sale` (venta con su hora, tasa registrada y precio cobrados; sesión PIN válida en ese momento aunque luego se bloquee; turno original aunque esté cerrado, recalculando lo esperado; nunca se rechaza por stock) + `private.record_sale` compartido con `create_sale` + columna `sales.offline_synced_at`. Cliente: `useOfflineQueue` (ventas rechazadas quedan "con error" sin frenar a las demás; nunca se borran solas; solo dueño/admin puede descartar), aviso si el equipo no pudo guardar la venta, límite de 15 s por venta, PIN sin internet con hash PBKDF2 local por 12 h (`pinCache.ts`; bloquear ya no revoca la sesión, "Cerrar estación" sí), arranque sin internet (sesión y contexto guardados; consultas `offlineFirst`), cierre de turno bloqueado con ventas pendientes. Pruebas: `09_offline_sales.test.sql` (17) + `offline.test.ts` (7). Pendiente: probar el flujo real sin internet con una cuenta de prueba.
- **Etapa 3 — Sistema visual y POS/Panel**: base de componentes y rediseño por pantallas. Avance: modo oscuro en Tinta `#14161A` / `#1B1E24` / `#2B2F37` con Piedra para texto secundario; eliminados los colores por módulo (`--mod-*`) y los degradados del menú. Plan de rediseño en 3 versiones LISTO para elegir (2026-12-02): https://claude.ai/artifact/1oMooNLCbcbstvkWmpyf6A — V1 "Marfil operativo" (claro, evolución de lo actual), V2 "Tinta nocturna" (oscuro, táctil, teclado numérico en caja), V3 "Editorial de planta" (reglas finas, cifras grandes, sin tarjetas). Cada una con llenapp.com, portal de pedidos, POS, panel, cierre de caja y Control, con datos de `demo1`. El dueño las descartó (muy planas; además se había cambiado el logo). Nueva dirección (página "Propuesta + landing nueva" del mismo artifact): NO rehacer, pulir lo actual. Se quedan: logo `[ll]enapp` oficial y sello de planta (no tocar), panel oscuro actual, tarjetas con íconos, tanques con tubo, F1–F9, Control. Mejoras propuestas: POS con tarjetas de 120 px e íconos (de V2), vuelto con botones grandes y teclado numérico (de V2; hoy el chip elegido casi no se distingue), unidades de caja como cifras grandes (de V3), columnas de chofer con progreso (de V2), portal en 3 pasos (de V2). Paleta: misma familia + Azul hielo `#6DA4FF`, Azul profundo `#1553D6` para relieve de botones, superficie alta `#23262D`, resplandor azul solo en landing y momentos clave (requiere aprobar este ajuste al Manual). Landing nueva con capturas reales de `demo1`, módulos interactivos con puntos animados, tanques animados y logo que se llena. Capturas actuales salen a 800 px desde el navegador integrado; las finales se toman tras aprobar el rediseño.
- **Etapa 4 — Landing, portal de pedidos y Control**.
- **Etapa 5 — Manual de uso** (contenido y diseño, con capturas de la UI final).
- **Etapa 6 — Documento legal** (solo diseño y claridad; las cláusulas las valida el abogado).
- **Etapa 7 — Endurecimiento**: acceso a Control, antispam del portal, vencimiento de licencias y pruebas de flujos completos. Incluir publicación automática de la web desde GitHub (Cloudflare Pages + secreto `CLOUDFLARE_API_TOKEN`).

### Pedidos del cliente (2026-12-02) — PUBLICADOS 2026-12-02 (PR #3 unido; respaldo previo `backup-2026-12-02_0929.tar.gz.gpg`; migración `20261203000000` aplicada; web y Control publicadas y verificadas; venta de prueba n.º 184 en `demo1` con vuelto Bs 70 y redondeo Bs 2,09 registrado; pedido demo #0001 quedó asignado a Luis por la prueba)
1. **Vuelto en Bs editable en el POS** — HECHO. Migración `20261203000000_change_rounding.sql`: `private.record_sale` acepta un vuelto hasta 0,50 USD distinto del exacto (solo si había vuelto que dar) y guarda la diferencia en `sales.change_rounding_ves` (Bs, positivo = la planta entregó de más). Lo esperado del turno ya usa el vuelto realmente entregado. POS (`PaymentPanel.tsx`): campo "En bolívares" editable + botones de redondeo (múltiplos de 5/10/50/100 dentro del límite) + aviso "Entregas Bs X de más/menos". Prueba `10_change_rounding.test.sql` (7) y `payment.test.ts`.
2. **Despacho: arrastrar pedidos hacia los choferes** — HECHO. Pestaña renombrada "Asignar choferes"; "Sin asignar" a la izquierda y todos los choferes visibles en rejilla (sin desplazamiento lateral); zona de soltar resaltada; además de arrastrar, cada pedido trae botones "Asignar a: Luis · Ana" (y "Pasar a:" para reasignar) que no inician arrastre.
3. **Cierre de caja con resumen de productos** — HECHO. Panel → Caja: cada caja con turno abierto muestra "Vendido en este turno" (unidades por producto) y el detalle de cada turno trae la tabla "Productos vendidos" (unidades y monto) + total de redondeo de vuelto. Solo lo ve dueño/admin (RLS de ventas); el cierre ciego del POS no lo muestra a propósito.

### Pendientes Inmediatos
1. **v1.01 — Cobros SaaS + Bot de Telegram**: Reporte de pago mensual desde el panel + alertas instantáneas a Telegram + botón `+30 días` en Control.
2. **Paquete Legal (Claude Sonnet)**: Subir `LLENAPP.md` para redactar Términos, Contrato SaaS y Privacidad (Venezuela / no fiscal).
3. **Confirmar indexación Google (24–72 h)**: Revisar `site:llenapp.com` y estado de `sitemap.xml`.
4. **Probar con primera planta piloto/cliente**: Alta desde `https://control.llenapp.com`.
