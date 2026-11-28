---
trigger: always_on
---

# Regla Automática de Continuidad — LlenApp

1. **Al iniciar cualquier tarea en este workspace**, lee `LLENAPP.md` completo antes de modificar código, estilos, base de datos, DNS o despliegues.
2. **Al finalizar cualquier petición** que realice cambios en el proyecto (código, UI, seguridad, SQL, Edge Functions, Cloudflare, Zoho, GitHub, respaldos o decisiones de negocio), **actualiza automáticamente `LLENAPP.md`** (secciones afectadas y la sección `6. Bitácora de Cambios Realizados y Pendientes`) y commitéalo junto con tus cambios.
3. Si el usuario pide hacer `git push`, sube también la actualización de `LLENAPP.md` a `https://github.com/LlenApp/llenapp.git`.
4. **Nunca rompas** el Manual de Marca v1.0 (`#14161A`, `#F5F3EC`, `#B9B7AE`, `#2F7DFF`), los 3 hashes SHA-256 del CSP en `public/_headers`, el `<Select>` custom de `src/components/Field.tsx`, la sanitización de teléfonos venezolanos sin `maxLength={11}`, ni la regla de `"Otra zona"` (nunca insertar en `delivery_zones`).
