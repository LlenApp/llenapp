# ERP para plantas de agua

Sistema web multiempresa para plantas purificadoras de agua (piloto: AguaDeliveri).
Las reglas del proyecto están en [CLAUDE.md](CLAUDE.md) y el despliegue en [docs/despliegue.md](docs/despliegue.md).

## Requisitos

- Node.js 22 o superior
- Docker Desktop abierto (para la base de datos local)

## Primera vez

```bash
npm install
```

```bash
npm run db:start
```

Copia `.env.example` a `.env.local`. Pega en `VITE_SUPABASE_ANON_KEY` el valor
`PUBLISHABLE_KEY` que muestra `npm run db:start`.

```bash
npm run dev
```

Abre <http://localhost:5173>. Los usuarios de prueba, con su contraseña, están al inicio de
[supabase/seed.sql](supabase/seed.sql): superadmin, dueño y vendedor.

## Comandos del día a día

| Comando | Qué hace |
|---|---|
| `npm run dev` | Abre la app en modo desarrollo |
| `npm run db:start` / `db:stop` | Enciende o apaga la base de datos local |
| `npm run db:reset` | Borra la base local y la recrea desde las migraciones y el seed |
| `npm run test:db` | Corre las pruebas de seguridad (RLS) de la base de datos |
| `npm run db:types` | Regenera los tipos de TypeScript después de cambiar la base |
| `npm run lint` / `build` | Revisa el código / compila para producción |

## Cambiar la base de datos

Nunca desde el panel de Supabase. Siempre con una migración nueva:

```bash
npx supabase migration new nombre_del_cambio
```

Escribe el SQL en el archivo creado y luego ejecuta `npm run db:reset`, `npm run test:db` y `npm run db:types`.

## Estructura

```
src/
  auth/         sesión, roles y protección de rutas
  components/   diseño (ui/ = shadcn) y layout
  lib/          cliente de Supabase, errores en español, tipos
  pages/        pantallas: panel (dueño), pos (vendedor), platform (superadmin)
supabase/
  migrations/   esquema versionado (la única fuente de verdad)
  tests/        pruebas pgTAP de seguridad
  seed.sql      datos de prueba SOLO para local
.github/workflows/
  ci.yml        lint + build + pruebas en cada push
  backup.yml    respaldo diario cifrado a Google Drive
```

## Nota sobre los puertos

La base local usa los puertos **553xx** (API en 55321, Studio en <http://127.0.0.1:55323>),
para no chocar con otro proyecto de Supabase que haya en esta PC en los puertos 543xx.
