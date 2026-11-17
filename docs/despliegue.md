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

## 3. Cloudflare Pages (hosting gratis con uso comercial)

1. dash.cloudflare.com → **Workers & Pages → Create → Pages → Connect to Git** y elige `agua-erp`.
2. Configuración de compilación:
   - Framework preset: **React (Vite)**
   - Build command: `npm run build`
   - Build output directory: `dist`
3. **Environment variables:** no hace falta ninguna. La URL y la clave pública están en
   `.env.production`. Si agregas `VITE_SUPABASE_URL` en Cloudflare, debe ser solo el dominio
   (`https://<ref>.supabase.co`), **sin** `/rest/v1/`: las variables de Cloudflare pesan más que el archivo.
4. Deploy. Cada `git push` a `main` publica solo.

Los archivos `public/_redirects` (para que funcionen las rutas de la SPA) y
`public/_headers` (cabeceras de seguridad) ya están listos.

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
exporta la base, la **cifra** con una frase secreta y la sube a Drive. Guarda 30 días.
Mientras falten los secretos, solo muestra un aviso y no falla.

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

Eso crea la carpeta `backup/` con `roles.sql`, `schema.sql` y `data.sql`. Para cargarla en un proyecto
de Supabase nuevo se usa `psql` en ese orden. Si llega ese día, pídeme ayuda y lo hacemos juntos.

---

## Nota sobre el plan gratis de Supabase

Supabase **pausa** los proyectos gratis tras 7 días sin actividad. Con la planta vendiendo a diario
no debería pasar. Si se pausa, se reactiva desde el panel sin perder datos.
