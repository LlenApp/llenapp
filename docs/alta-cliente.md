# Dar de alta un cliente nuevo

Hay dos formas. Elige según el cliente.

## A. Empresa dentro de un proyecto existente (rápido, 2 minutos)

Sirve para la **demo**, para pruebas y para clientes pequeños que aceptan compartir el
proyecto de Supabase (cada empresa sigue sin ver nada de las demás gracias a RLS).

1. Entra como superadmin → **Plataforma** → **Nueva empresa**.
2. Completa los 4 pasos del asistente: empresa, dueño (correo + contraseña temporal),
   plan (Base o Pro) y si quieres cargar los productos típicos de planta de agua.
3. Copia el mensaje final y envíaselo al dueño. La contraseña, por otro medio.
4. El dueño entra, pone precios y activa los productos, mide los tanques, carga la tasa
   si hace falta y crea su personal.

Para la **demo**: Plataforma → **Abrir demo**. Crea "Agua Demo" con 14 días de ventas,
cierres de caja, pedidos y clientes ficticios, y te deja dentro. Usa el selector de
empresa (arriba a la izquierda) para volver a tu empresa o a Plataforma.

## B. Proyecto propio para el cliente (lo recomendado por CLAUDE.md)

Cada cliente con su propio proyecto gratis de Supabase: sus 500 MB y sus respaldos son
solo suyos, y un problema en un cliente no afecta a los demás.

1. **Supabase:** crea un proyecto nuevo (East US). Guarda la contraseña de la base.
   En Authentication desactiva "Allow new users to sign up".
2. **Base de datos** (desde tu PC, en la carpeta del proyecto):

   ```bash
   npx.cmd supabase link --project-ref REF_DEL_CLIENTE
   npm run db:push
   npx.cmd supabase functions deploy create-staff --project-ref REF_DEL_CLIENTE --use-api
   npx.cmd supabase functions deploy onboard-tenant --project-ref REF_DEL_CLIENTE --use-api
   ```

   Ojo: `supabase link` cambia el proyecto "activo" de tu PC. Vuelve a enlazar Agualivery
   cuando termines (`--project-ref xoobhoqopxeeuikdvjco`).
3. **Superadmin del proyecto:** crea tu usuario en Authentication → Users y ejecuta en el
   SQL Editor: `insert into public.platform_admins (user_id) select id from auth.users where email = 'tu-correo';`
4. **Sitio:** en Cloudflare Pages crea otro proyecto conectado al mismo repositorio, con
   estas variables de entorno (solo valores públicos):
   - `VITE_SUPABASE_URL` = `https://REF_DEL_CLIENTE.supabase.co` (solo el dominio, sin `/rest/v1`)
   - `VITE_SUPABASE_ANON_KEY` = la clave **publishable** del proyecto del cliente
   Estas variables reemplazan a las de `.env.production` (que son las de Agualivery).
5. **Empresa:** entra al sitio nuevo como superadmin y usa el asistente (forma A).
6. **Tasa BCV y respaldo:** los flujos de GitHub sirven a un proyecto por repositorio.
   Para otro cliente, haz un *fork* privado del repositorio (o una copia) y configura ahí
   los secretos de ese cliente (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
   `SUPABASE_DB_URL`, `BACKUP_PASSPHRASE`, `RCLONE_CONFIG`) como en `docs/despliegue.md`.
   El respaldo va al Google Drive **del cliente**.

## Antes de entregar

- [ ] El dueño entra y ve su panel.
- [ ] Productos con precio y activos; atajos F1–F9 asignados.
- [ ] Tanques medidos y tasa del día cargada.
- [ ] Estación (laptop) creada y PIN de cada vendedor probado.
- [ ] Un turno de caja abierto y cerrado de prueba.
- [ ] Si es plan Pro: productos marcados "se puede pedir por la web" y un pedido de prueba
      desde `/pedir/<empresa>`.
- [ ] El primer respaldo llegó al Drive del cliente.
