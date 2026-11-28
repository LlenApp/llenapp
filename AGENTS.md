# AGENTS.md — Instrucciones Obligatorias para Agentes en LlenApp

1. **Fuente de verdad**: Lee completo [`LLENAPP.md`](./LLENAPP.md) antes de tocar código, estilos, base de datos, DNS o despliegues.
2. **Actualización obligatoria en cada petición**: Cada vez que completes un cambio en código, infraestructura, configuración o estado del proyecto, **actualiza [`LLENAPP.md`](./LLENAPP.md)** (sección 2 y sección 6 "Bitácora de Cambios Realizados y Pendientes") antes de terminar tu respuesta y commitéalo junto con tus cambios.
3. **Respetar estrictamente**:
   - Manual de Marca v1.0 (`#14161A`, `#F5F3EC`, `#B9B7AE`, `#2F7DFF`, cero arcoíris, espaciado exacto del logo en `src/components/Logo.tsx`).
   - Todas las reglas **NO ROMPER** de `LLENAPP.md` (CSP SHA-256 en `public/_headers`, `<Select>` custom en `src/components/Field.tsx`, teléfonos VE sin `maxLength={11}`, `"Otra zona"` sin insertar en `delivery_zones`, BD limpia sin datos demo, PowerShell 5.1 sin `&&` usando `npm.cmd`).
