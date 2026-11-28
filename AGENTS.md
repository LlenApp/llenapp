# LlenApp — Memoria del Proyecto y Reglas Obligatorias (AGENTS.md)

> Este archivo es la **fuente de verdad** para cualquier agente que continúe trabajando en **LlenApp**.
> Léelo completo antes de tocar código, estilos, base de datos o despliegues.

## 1. Qué es LlenApp
Sistema web multiempresa (multi-tenant) y modular para plantas purificadoras / embotelladoras de agua en Venezuela:
- **App principal + Portal público de pedidos**: `https://llenapp.com` (build en `dist/`, `npm.cmd run build`).
- **Consola privada del proveedor (Control)**: `https://control.llenapp.com` (build en `dist-control/`, `npm.cmd run build:control`, config `vite.control.config.ts`).
- **Instalador de escritorio Windows**: `desktop/Instalar-LlenApp-PC.ps1` (apunta a `https://llenapp.com`).
- **Idioma**: Interfaz 100 % en español venezolano claro; código, identificadores, migraciones SQL y mensajes de commit en inglés.

## 2. Infraestructura y Cuentas
- **Repositorio local**: `C:\Users\DELL Latitude 7420\Desktop\agua\agua` (rama `main`).
- **Supabase (producción)**: proyecto `xoobhoqopxeeuikdvjco` (`https://xoobhoqopxeeuikdvjco.supabase.co`).
  - **Base de datos limpia**: `Agualivery` (demo) fue eliminado intencionalmente (`tenants = 0`). **NO crear datos demo** salvo que el usuario lo pida explícitamente.
- **Cloudflare**:
  - Cuenta corporativa nueva del dueño: **`startupllenapp@gmail.com`** (Account ID: `43e9c3f40066f291a99330a010fad73c`, Zone ID de `llenapp.com`: `8b6b2433948d8547cc7323e357eab99d`).
  - Proyectos Cloudflare Pages activos en `startupllenapp@gmail.com`:
    - `llenapp` (`llenapp-8xl.pages.dev`) → dominios `llenapp.com` y `www.llenapp.com`
    - `llenapp-control` (`llenapp-control-d2p.pages.dev`) → dominio `control.llenapp.com`

## 3. Manual de Marca v1.0 ("Tinta, marfil y un solo azul") — NO ROMPER
- **Paleta única**:
  - Tinta: `#14161A`
  - Marfil: `#F5F3EC`
  - Piedra: `#B9B7AE`
  - Azul llenado (único color de acción): `#2F7DFF`
- **Prohibido**: colores arcoíris por módulo, degradados llamativos, glassmorphism, sombras oscuras pesadas, emojis como íconos.
- **Tipografía**: `Bricolage Grotesque` (títulos), `Inter` (cuerpo), `JetBrains Mono` (montos, códigos, referencias, PIN).
- **Logo (`src/components/Logo.tsx`)**: Wordmark `[ll]enapp` con `viewBox="0.7 0.7 25.6 30.6"` y `gap-[0.06em]` para kerning óptico uniforme entre los dos tubos y `enapp`. **No cambiar el espaciado sin permiso.**
- **Tanques en Dashboard y Landing**: dos tubos verticales tipo cápsula (`Agua filtrada` y `Agua cruda`).
- **Títulos dinámicos**: `document.title` muestra `${companyName} · ... | LlenApp` en Login, AppShell y DriverPage.
- **Selectores (`src/components/Field.tsx`)**: `<Select>` usa un contenedor flexbox con `<ChevronDown />` de Lucide y `<select className="absolute inset-0 opacity-0">` encima para evitar el desfase vertical y la doble flecha en Chromium de Windows. **No revertir a `<select>` nativo visible.**

## 4. Reglas Técnicas y de Seguridad — NO ROMPER
1. **RLS y multiempresa**: RLS activo en TODAS las tablas, aislado por `tenant_id`. Toda lógica crítica (ventas, pagos, agua, caja, anulaciones) vive en RPCs transaccionales `security definer`.
2. **Validación estricta (`src/lib/validation.ts`)**:
   - Nombres: solo letras y espacios (sin números ni símbolos).
   - Teléfonos venezolanos: solo dígitos, máximo 11 dígitos empezando por `0`. Convierte automáticamente `+58 412-...` o `58412...` a `0412...`.
   - **Nunca poner `maxLength={11}` en inputs de teléfono** (truncaría `+584127558246` antes de que `sanitizeVePhone` lo convierta).
3. **"Otra zona" en Portal de Pedidos (`src/pages/public/OrderPortalPage.tsx`)**:
   - Si el cliente elige `"Otra zona (mi sector no aparece)"`, se envía `p_zone_id: null` y se concatena `Sector: ...` en `p_notes`.
   - **NUNCA insertar el texto del cliente en `delivery_zones`**.
4. **Borrado inteligente y Auditoría**:
   - Botones de papelera en Productos, Clientes y Pedidos cancelados (política RLS `orders_delete_cancelled`).
   - `AuditPage.tsx` filtra por `tenants.settings.audit_reset_at`, el cual se actualiza cuando Control ejecuta `reset_tenant`, para que una planta entregada en cero arranque con 0 registros visibles en Auditoría.
5. **Edge Functions (ya desplegadas en Supabase)**:
   - `control` (v3), `report-payment` (v3 — con parseo decimal seguro `1.50` != `150`), `create-staff` (v4), `sync-bcv` (v2): todas tienen CORS estricto que ya incluye `llenapp.com`, `www.llenapp.com`, `control.llenapp.com` y `*.llenapp.pages.dev`.
   - `onboard-tenant` (v2) y `add-owner` (v2): neutralizadas a `410 Gone`.
6. **Cabeceras de seguridad (`public/_headers`) y SPA**:
   - Incluye HSTS y CSP estricta con los 3 hashes SHA-256 exactos de los scripts inline de tema oscuro (`index.html` y `control/index.html`):
     `'sha256-WUQ8NgFaFPC9y0NaUaL1Y8dr6ebDz7TMBbdx1lhz1Bw='`, `'sha256-JlvsLMiWyYsRfNCCHmXJl5VjR/HfBW8G/w8jbnkDA+U='`, y `'sha256-A8mEKhS++6moPbglMF7dcqaqsOzgj72q4cG5Ek0mrPw='`, más `https://static.cloudflareinsights.com` para Web Analytics.
   - Si editas los scripts inline de `index.html` o `control/index.html`, DEBES recalcular esos hashes SHA-256 en `public/_headers`.
   - **NO crear `_redirects`** para Cloudflare Pages: `public/assets/404.html` maneja el enrutamiento SPA nativo.
   - Al subir por Direct Upload API a Cloudflare Pages, adjuntar siempre `_headers` en el FormData del deployment.

## 5. Entorno Windows / PowerShell 5.1 del Usuario
- PowerShell 5.1 **no soporta `&&`**. Encadenar con `; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }`.
- Siempre anteponer Node y Git al `PATH` en cada comando de terminal:
  ```powershell
  $env:Path = "$env:LOCALAPPDATA\Programs\nodejs;C:\Users\DELL Latitude 7420\AppData\Local\Microsoft\WinGet\Packages\Git.MinGit_Microsoft.Winget.Source_8wekyb3d8bbwe\cmd;$env:Path"
  ```
- Usar `npm.cmd` (no `npm`).

## 6. Estado Actual y Próximos Pasos Exactos
- **En producción con HTTPS activo (en `startupllenapp@gmail.com`)**:
  - `https://llenapp.com` y `https://www.llenapp.com` (Cloudflare Pages `llenapp`)
  - `https://control.llenapp.com` (Cloudflare Pages `llenapp-control`)
  - Base de datos Supabase (`xoobhoqopxeeuikdvjco`) limpia (`0` empresas demo) y endurecida con RLS + 25 índices + Edge Functions CORS estricto.
- **Próximo paso opcional del usuario**:
  - Configurar correo corporativo (`ayuda@llenapp.com` / `admin@llenapp.com`) en **Zoho Mail Free Forever** agregando sus registros TXT/MX/SPF/DKIM en el DNS de Cloudflare de `llenapp.com` (Zone ID `8b6b2433948d8547cc7323e357eab99d`).
  - Opcional: dar de alta la primera planta real desde `https://control.llenapp.com`.
