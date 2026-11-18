# ERP para plantas de agua

Sistema web multiempresa para plantas purificadoras de agua (piloto: Agualivery).
Las reglas del proyecto están en [CLAUDE.md](CLAUDE.md), el despliegue en [docs/despliegue.md](docs/despliegue.md)
y cómo dar de alta un cliente nuevo en [docs/alta-cliente.md](docs/alta-cliente.md).

## Qué incluye

| Fase | Contenido | Dónde |
|---|---|---|
| 0 | Empresas, módulos, roles, RLS, auditoría, despliegue y respaldo | Panel → Empresa, Personal, Auditoría |
| 1 | Productos, tasa BCV, tanques, recetas, POS con PIN, nota con QR | `/pos`, Panel → Productos, Agua, Tasa, Ventas |
| 2 | Turnos de caja con cierre a ciegas, pago móvil, reportes, auditoría | Panel → Caja, Pago móvil, Reportes |
| 3 | Portal del cliente (PWA), despacho, manifiesto, repartidor, clientes, WhatsApp | `/pedir/<empresa>`, `/reparto`, Panel → Despacho, Clientes |
| 4 | Panel superadmin, asistente de alta, empresa demo | `/plataforma` |
| Pro | Calidad del agua y mantenimiento | Panel → Calidad, `/calidad` |

Las pruebas automáticas (`npm run test:db`) cubren seguridad, ventas, agua, caja, pedidos,
plataforma y calidad.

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

Para que funcione "Agregar personal", en otra terminal:

```bash
npx supabase functions serve
```

Abre <http://localhost:5173>. Los usuarios de prueba, su contraseña y los PIN están al inicio de
[supabase/seed.sql](supabase/seed.sql): superadmin, dueño, vendedor y la **estación** (la laptop de
planta: entra con su correo y luego cada vendedor pone su PIN).

## Comandos del día a día

| Comando | Qué hace |
|---|---|
| `npm run dev` | Abre la app en modo desarrollo |
| `npm run db:start` / `db:stop` | Enciende o apaga la base de datos local |
| `npm run db:reset` | Borra la base local y la recrea desde las migraciones y el seed |
| `npm run test:db` | Corre las pruebas de la base: seguridad (RLS), ventas, agua, anulaciones |
| `npm test` | Corre las pruebas rápidas del frontend (cálculo de pagos, lectura de la tasa BCV) |
| `npm run db:push` | Sube las migraciones nuevas a Supabase (producción), por la API |
| `npm run db:types` | Regenera los tipos de TypeScript después de cambiar la base |
| `npm run lint` / `build` | Revisa el código / compila para producción |

## Cambiar la base de datos

Nunca desde el panel de Supabase. Siempre con una migración nueva:

```bash
npx supabase migration new nombre_del_cambio
```

Escribe el SQL en el archivo creado y luego ejecuta `npm run db:reset`, `npm run test:db` y `npm run db:types`.

## Cómo funciona el punto de venta

- La laptop entra con la cuenta **estación** (solo puede vender). Cada vendedor desbloquea con su PIN;
  la venta queda a su nombre. Se bloquea sola tras 3 minutos sin uso. 5 PIN errados = 5 minutos de espera.
- Atajos: **F1–F9** agregan productos, **+/-** cambian la última línea, **Enter** cobra, **Esc** vacía o vuelve.
  En el cobro, **1–5** eligen la forma de pago.
- La venta la calcula la base de datos (precio, tasa y vuelto) en una sola transacción. Si se cae
  internet y se reintenta, no se duplica.
- Las recargas descuentan agua filtrada al vender; el hielo descuenta agua al **producir** el lote.
- La nota de entrega lleva un QR firmado: `/v/<id>?s=<firma>` muestra la nota sin iniciar sesión,
  y un enlace alterado no se abre.

## Estructura

```
src/
  auth/         sesión, roles y protección de rutas
  components/   diseño (ui/ = shadcn) y layout
  lib/          cliente de Supabase, errores en español, tipos
  pages/        pantallas: panel (dueño), pos (vendedor), platform (superadmin)
supabase/
  migrations/   esquema versionado (la única fuente de verdad)
  functions/    Edge Functions (create-staff: alta de personal)
  tests/        pruebas pgTAP de seguridad
  seed.sql      datos de prueba SOLO para local
.github/workflows/
  ci.yml        lint + build + pruebas en cada push
  backup.yml    respaldo diario cifrado a Google Drive
  bcv-rate.yml  tasa BCV dos veces al día
scripts/        lector de la página del BCV
```

## Nota sobre los puertos

La base local usa los puertos **553xx** (API en 55321, Studio en <http://127.0.0.1:55323>),
para no chocar con otro proyecto de Supabase que haya en esta PC en los puertos 543xx.
