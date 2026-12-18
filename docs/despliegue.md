# Despliegue y respaldos (paso a paso)

Estos pasos se hacen **una vez por cliente**. Son cosas que solo puedes hacer tú,
porque necesitan tus cuentas y contraseñas. Tómate tu tiempo; nada aquí cuesta dinero.

> Regla de oro: la clave `service_role` / `secret` de Supabase y la contraseña de la
> base de datos **nunca** van en el código ni en `.env.local`. Solo en los "Secrets" de GitHub.

---

## 1. Repositorio en GitHub (privado)

1. Entra a github.com → **New repository**.
2. Nombre: `agua-erp`. Marca **Private** (importante: así nadie ve el código, y GitHub
   no apaga las tareas programadas por inactividad). No marques "Add README".
3. En tu PC, dentro de la carpeta del proyecto:

```bash
git remote add origin https://github.com/TU_USUARIO/agua-erp.git
```

```bash
git push -u origin main
```

Al subirlo, la pestaña **Actions** corre la CI: lint, compilación y las pruebas de seguridad de la base de datos.

## 2. Proyecto de Supabase (remoto, plan gratis)

1. supabase.com → **New project**. Región: **East US (North Virginia)**, que es la más cercana a Venezuela.
2. Guarda la contraseña de la base de datos en tu gestor de contraseñas.
3. En **Authentication → Sign In / Providers**: desactiva **Allow new users to sign up**.
   Los usuarios los crea el dueño o el superadmin, no cualquiera.
4. En **Authentication → URL Configuration**: pon como Site URL la dirección de Cloudflare (paso 3).
5. Sube las migraciones desde tu PC. Si tu internet no tiene IPv6 (común en Venezuela),
   `db push` no conecta; usa en su lugar `npm run db:push`, que va por la API de Supabase:

```bash
npx supabase login
```

```bash
npx supabase link --project-ref TU_PROJECT_REF
```

```bash
npx supabase db push
```

`db push` aplica los archivos de `supabase/migrations`. **No** carga `seed.sql`
(los usuarios de prueba son solo para tu PC).

Luego publica la función que crea personal:

```bash
npx supabase functions deploy create-staff
```

6. Crea el primer usuario (tú, el superadmin): **Authentication → Users → Add user**.
   Luego, en **SQL Editor**, ejecuta esto (cambia el correo):

```sql
insert into public.platform_admins (user_id)
select id from auth.users where email = 'tu-correo@ejemplo.com';
```

Este es el único cambio manual permitido, porque son datos y no esquema.

## 3. Cloudflare Pages (`llenapp.com` y `control.llenapp.com`)

El sistema compila **dos sitios estáticos independientes** desde este mismo repositorio para que tus clientes nunca descarguen ni vean tu panel de proveedor:

### 3.1 Sitio principal de clientes (`llenapp.com`)
1. dash.cloudflare.com → **Workers & Pages → Create → Pages → Connect to Git** y elige el repositorio.
2. Configuración de compilación:
   - Framework preset: **React (Vite)**
   - Build command: `npm run build`
   - Build output directory: `dist`
3. **Custom domains:** agrega `llenapp.com` y `www.llenapp.com` (si compras el dominio en **Cloudflare Registrar**, el DNS y SSL quedan listos automáticamente).
   - `llenapp.com` mostrará la landing comercial (o llevará al panel si el usuario ya inició sesión).
   - `llenapp.com/agualivery` abrirá directo el portal de pedidos de esa empresa (`/pedir/agualivery` redirige automáticamente a `/agualivery`).
4. En **Supabase → Authentication → URL Configuration**, actualiza **Site URL** a `https://llenapp.com` y agrega `https://llenapp.com/recuperar` en **Redirect URLs**.

### 3.2 Tu portal privado de proveedor (`control.llenapp.com`)
1. En Supabase (una sola vez), define tu clave maestra secreta (mínimo 16 caracteres) y despliega las funciones:
   ```bash
   npx.cmd supabase secrets set CONTROL_SECRET="una-frase-larga-y-secreta-solo-tuya"
   npx.cmd supabase functions deploy control --use-api
   npx.cmd supabase functions deploy create-staff --use-api
   npx.cmd supabase functions deploy report-payment --use-api
   ```
2. En Cloudflare Pages crea un **segundo proyecto** conectado al mismo repositorio:
   - Build command: `npm run build:control`
   - Build output directory: `dist-control`
   - Custom domain: `control.llenapp.com`
3. Opcional recomendado (gratis): en Cloudflare **Zero Trust → Access → Applications**, protege `control.llenapp.com` con una política de correo (One-Time PIN a tu email) para doble capa de seguridad.

### Correo de bienvenida para el dueño de una planta

El asistente de alta solicita el correo después de que se crea la planta. Si el
envío falla, Control permite reintentarlo sin volver a crear la empresa.

1. En **Authentication → URL Configuration**, comprueba que el **Site URL** sea
   `https://llenapp.com`. Conserva las URL actuales y añade
   `https://llenapp.com/recuperar?bienvenida=1` a las redirecciones permitidas.
2. En **Authentication → Email Templates → Reset password**, usa el asunto
   **Configura tu contraseña de LlenApp** y copia el HTML desde
   `supabase/templates/recovery.html`. La misma plantilla muestra la bienvenida
   o la recuperación normal según la redirección. Conserva el SMTP existente.
3. Publica primero el sitio web con la ruta `/recuperar` actualizada y después
   Control. Prueba el alta con una cuenta de prueba y comprueba que el enlace se
   use una sola vez. Comprueba también la recuperación desde la pantalla de acceso.

---

## 4. Tasa BCV automática

El flujo `.github/workflows/bcv-rate.yml` lee la tasa oficial del BCV a las 7:00 a. m. y 6:00 p. m.
y la carga para todas las empresas. Necesita dos secretos en GitHub (Settings → Secrets → Actions):

| Secret | Valor |
|---|---|
| `SUPABASE_URL` | Supabase → Project Settings → API → Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API Keys → **secret** (solo aquí, nunca en el frontend) |

Pruébalo en Actions → **BCV exchange rate** → **Run workflow**. Si la página del BCV falla o cambia,
el flujo avisa con error y el dueño fija la tasa a mano en **Panel → Tasa**: el sistema nunca inventa una tasa.

## 5. Primer uso en la planta

1. Entra como superadmin, crea la empresa con el dueño (por ahora con `create_tenant` en el SQL Editor;
   el asistente de alta llega en la Fase 4).
2. El dueño entra al panel: carga **tanques**, **productos** con sus litros, la **tasa** y el **personal**.
3. Crea una cuenta **Estación** (Personal → Agregar → Estación) y úsala para entrar en la laptop de planta.

## 6. Respaldo diario a Google Drive del cliente

El flujo `.github/workflows/backup.yml` corre todos los días a las 3:00 a. m. (hora de Venezuela):
exporta la base y los comprobantes de pago, los **cifra** con una frase secreta, comprueba que el archivo
se puede abrir y lo sube a Drive. Guarda 30 días. Si falta un secreto o algo queda incompleto, el flujo
**falla** y GitHub te avisa por correo. Para los comprobantes usa los dos secretos de la sección 4.

### 6.1 Conectar Google Drive con rclone (en tu PC, una sola vez)

1. Instala rclone: <https://rclone.org/downloads/> (ejecutable de Windows).
2. Ejecuta `rclone config` y responde:
   - `n` (nuevo) → nombre: **gdrive** → tipo: **drive**
   - client_id y client_secret: vacíos (Enter)
   - scope: **drive.file** (solo ve los archivos que él mismo crea)
   - Para el resto, Enter. Cuando abra el navegador, entra con la **cuenta de Google del cliente**.
3. Ejecuta `rclone config file` para ver dónde quedó `rclone.conf`. Ábrelo y copia la sección `[gdrive]` completa.

### 6.2 Secrets en GitHub

Ve a Repo → **Settings → Secrets and variables → Actions → New repository secret**:

| Secret | Valor |
|---|---|
| `SUPABASE_DB_URL` | Supabase → **Connect** → *Session pooler* (URI), con tu contraseña puesta |
| `BACKUP_PASSPHRASE` | Una frase larga inventada. **Guárdala en tu gestor de contraseñas: sin ella no se puede abrir ningún respaldo.** |
| `RCLONE_CONFIG` | El texto copiado en 6.1 |

Opcional en la pestaña **Variables**: `BACKUP_DRIVE_FOLDER` (por defecto `respaldos-erp`) y `BACKUP_KEEP_DAYS` (por defecto `30`).

### 6.3 Probarlo

Actions → **Daily database backup** → **Run workflow**. Al terminar, revisa la carpeta en Drive.

### 6.4 Restaurar un respaldo (en caso de desastre)

```bash
gpg --decrypt backup-AAAA-MM-DD_HHMM.tar.gz.gpg | tar -xzf -
```

Eso crea la carpeta `backup/` con `roles.sql`, `schema.sql`, `data.sql` y `storage/payment-proofs/`. Para cargarla en un proyecto
de Supabase nuevo se usa `psql` en ese orden. Si llega ese día, pídeme ayuda y lo hacemos juntos.

---

## Nota sobre el plan gratis de Supabase

Supabase **pausa** los proyectos gratis tras 7 días sin actividad. Con la planta vendiendo a diario
no debería pasar. Si se pausa, se reactiva desde el panel sin perder datos.


## Transición del POS a operación en línea

El sistema se entregará por primera vez con los datos operativos en cero. Las colas antiguas son descartables y el cliente nuevo las elimina al abrirse en cada navegador. Al volver a abrir la aplicación también se retira la caché anterior.

La migración retira `sync_offline_sale` y conserva los registros que ya existen en la base. El reinicio de datos operativos para la entrega se realiza por separado al cierre de los demás cambios.

## Registro del portal de pedidos

El portal usa códigos de correo de Supabase Auth. La configuración local de `supabase/config.toml` habilita el registro por email con confirmación y usa `supabase/templates/portal-otp.html` tanto para registro como para ingreso. Los mensajes locales se consultan en Mailpit, desde la URL que devuelve `supabase status`.

Para una publicación autorizada, configura el envío SMTP de Auth y las dos plantillas de código en el proyecto alojado. El cliente usa el código de seis dígitos de `{{ .Token }}`. Verifica el correo con una cuenta de prueba antes de compartir el portal con clientes. El perfil se limita a la cuenta verificada y a la planta. Solo el correo se verifica durante el registro.

## Entrega con datos operativos en cero

Esta entrega usa el reinicio por planta de Control. La migración `20261209140754_prepare_delivery_reset.sql` prepara el procedimiento y agrega los perfiles del portal y los ajustes de caja al resumen de eliminación.

1. Identifica la planta por UUID y slug y confirma cuáles son las plantas de prueba. Conserva cuentas, personal, módulos y licencias. Los clientes del portal deberán completar nuevamente su ficha de esa planta con su correo verificado.
2. Antes del reinicio definitivo, pausa la recepción y el registro de operaciones de esa planta. Verifica un respaldo restaurable de la base y archiva los comprobantes de `payment-proofs` bajo el prefijo exacto `<tenant_id>/`, incluidos los archivos sin una referencia vigente.
3. En la ventana autorizada, aplica las migraciones pendientes y usa la operación de reinicio de la planta confirmada en Control. El reinicio conserva la empresa y recompone la caja principal, las zonas, los turnos de entrega, las plantillas y los valores operativos iniciales. Guarda el resumen de filas eliminadas. La eliminación de archivos se hace aparte por la API de Storage, solo sobre los objetos archivados de ese prefijo.
4. Verifica que la planta tenga cero ventas, cobros, pedidos, clientes, perfiles del portal, existencias, tasas propias, movimientos y ajustes de caja, y cero turnos abiertos. La numeración de ventas y pedidos vuelve a uno. La caja principal, la configuración inicial, el personal y los accesos deben seguir disponibles. Comprueba también que las otras plantas conservan sus datos.
5. Configura el catálogo y los datos reales de la planta y abre el primer turno cuando empiece la operación.


## Demo pública de pedidos

Después de aplicar la migración del plan único, ejecuta `supabase/demo/public_portal_demo.sql` en el entorno autorizado antes de activar el enlace de la portada. La operación crea una empresa ficticia independiente y puede repetirse sin duplicar el catálogo. Comprueba `/demo-llenapp` con una sesión de visitante y confirma que el catálogo y el aviso de prueba son visibles.
