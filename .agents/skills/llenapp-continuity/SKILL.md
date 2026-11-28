---
name: llenapp-continuity
description: >-
  Mantiene LLENAPP.md actualizado automáticamente tras cada cambio en el proyecto LlenApp
  y garantiza continuidad sin pérdidas entre distintas cuentas de Antigravity o herramientas de IA (como Claude).
  Activar automáticamente al finalizar cualquier modificación de código, UI, SQL, DNS, Cloudflare, Zoho o GitHub en LlenApp.
---

# Skill: Continuidad Automática de LlenApp (`LLENAPP.md`)

## Propósito
Asegurar que `LLENAPP.md` en la raíz del repositorio (`C:\Users\DELL Latitude 7420\Desktop\agua\agua\LLENAPP.md`) sea siempre la **fuente de verdad viva y actualizada** para cualquier agente de IA, cualquier cuenta de Google Pro / Antigravity y sesiones externas (como Claude Sonnet para documentación legal o comercial).

## Procedimiento Obligatorio en Cada Petición con Cambios

1. **Antes de editar**:
   - Leer `LLENAPP.md` para verificar el estado actual, las cuentas activas, los IDs de infraestructura y las reglas **NO ROMPER**.
2. **Al terminar los cambios solicitados por el usuario**:
   - Actualizar `LLENAPP.md` reflejando:
     - Cualquier cambio en infraestructura, dominios, DNS, cuentas, correos o secretos (Sección 2).
     - Cualquier cambio en reglas técnicas, migraciones SQL, Edge Functions o hashes CSP (Sección 4).
     - Nuevo ítem en **Completado** y actualización de **Pendientes Inmediatos** (Sección 6).
     - Cualquier cambio en planes, módulos o términos comerciales/legales (Sección 7).
3. **Control de versiones**:
   - Incluir `LLENAPP.md` en el `git commit` de la tarea (mensajes en inglés).
   - Cuando el remoto `https://github.com/LlenApp/llenapp.git` tenga credenciales activas, sincronizar con `git push origin main`.
4. **Reglas inviolables al trabajar en LlenApp**:
   - Manual de Marca v1.0 ("Tinta `#14161A`, Marfil `#F5F3EC`, Piedra `#B9B7AE`, Azul llenado `#2F7DFF`"; cero arcoíris; logo `[ll]enapp` con `viewBox="0.7 0.7 25.6 30.6"` y `gap-[0.06em]`).
   - Interfaz en español venezolano; código, SQL y commits en inglés.
   - PowerShell 5.1 sin `&&`; usar `npm.cmd` y anteponer Node + Git al `$env:Path`.
   - Base de datos de producción limpia (`0` empresas demo salvo petición explícita).
