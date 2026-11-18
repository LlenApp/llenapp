# Proyecto: ERP para plantas de agua (piloto: Agualivery)

Sistema web multiempresa y modular para plantas purificadoras de agua en Venezuela.
Primer cliente: Agualivery (Valencia / Naguanagua, Carabobo). Luego se reutiliza el núcleo
para gimnasios, minimarkets y restaurantes, así que el núcleo debe quedar desacoplado del rubro.

El dueño del proyecto programa desde una PC con Windows 11. La interfaz va en español;
el código, los nombres de tablas y los commits van en inglés.

## Stack (decidido)

- Frontend: React + Vite + TypeScript + Tailwind + shadcn/ui. Sitio estático (SPA + PWA).
- Backend: Supabase (PostgreSQL, Auth, RLS, Realtime, Storage). Toda la lógica crítica en funciones RPC de PostgreSQL.
- Hosting: Cloudflare Pages (plan gratis, permite uso comercial). NO usar Vercel (su plan gratis prohíbe uso comercial).
- Tareas programadas: pg_cron y GitHub Actions (tasa BCV diaria, respaldo diario de la base de datos a Google Drive del cliente).
- Cada cliente tiene su propio proyecto de Supabase gratis (500 MB, sin respaldos automáticos: los hacemos nosotros). Costo mensual objetivo: 0 USD.
- Migraciones SQL versionadas en `supabase/migrations`. Nunca cambiar el esquema a mano en el panel.

## Reglas de seguridad (obligatorias)

- RLS activado en TODAS las tablas. Cada fila lleva `tenant_id`; ninguna empresa ve datos de otra.
- Nunca poner la `service_role` key ni secretos en el frontend ni en el repositorio. Usar `.env.local` (en `.gitignore`).
- Ventas, pagos y movimientos de inventario solo se crean mediante RPC transaccionales (`security definer` con validación de rol y tenant).
- Las ventas nunca se borran: se anulan con motivo, usuario y hora, y se revierte el inventario.
- `audit_log` llenado por triggers; nadie puede editarlo ni borrarlo.
- Validar todas las entradas (zod en frontend, checks en SQL). Límite de pedidos web por teléfono y hora.

## Roles

superadmin (proveedor de la plataforma), owner (dueño), admin, seller (vendedor; con permiso `can_dispatch` también reparte en moto), customer (cliente web, identificado por teléfono, sin contraseña).
En la laptop de planta cada vendedor entra con un PIN de 4 dígitos para que cada venta quede a su nombre.

## Módulos (activables por empresa, tabla `tenant_modules`)

Base: núcleo, POS en planta, inventario de agua, caja y reportes básicos.
Pro: pedidos web (PWA), despacho/delivery (Kanban), clientes y recordatorio de recompra, calidad y mantenimiento.
Complementos futuros: fiscal (IVA, número de control), WhatsApp por API oficial, multisucursal.
La RLS también verifica que el módulo esté activo, no solo la interfaz.

## Reglas de negocio clave

- Precios base en USD; los Bs se calculan con la tasa BCV del día (automática, con opción de fijarla a mano). Cada venta congela precio y tasa.
- Pagos: Punto, Pago móvil (con referencia, verificado luego por el dueño), Efectivo Bs, Efectivo USD, USDT. Pagos mixtos y vuelto en ambas monedas.
- Sin créditos ni fiados.
- Tanques marcados como crudo o filtrado. La cisterna llena los crudos; el filtrado es un traspaso de crudo a filtrado. Las ventas descuentan de los tanques filtrados como un grupo.
- Agualivery: 11 tanques (5 × 1.000 L, 5 × 1.200 L, 1 × 500 L). Dos de 1.000 L son de agua filtrada; el resto, cruda. Todo esto lo configura el dueño, nada va fijo en el código.
- Recetas (BOM): litros por unidad. Recargas de 19, 12 y 5 L (el cliente trae su botellón). Hielo en bolsas de 1 kg, 3,5 kg y 7 kg (cubitos, hecho en máquina) y tubo de 1 kg (llenado a mano); 1 kg = 1 L. La producción de hielo es un lote que descuenta agua filtrada y suma bolsas al stock. Botellón nuevo de 19 L con tapa y tapas sueltas con stock por unidad.
- Merma por recarga configurable (por defecto 0 %). Ante tanque insuficiente: advertir (configurable a bloquear).
- Control de envases solo en delivery.
- Turnos de caja con fondo inicial, cierre, contado vs esperado y diferencia.
- Nota de entrega numerada con QR que apunta a `/v/[id]` firmado con HMAC. Leyenda "Documento no fiscal". Sin impresora: se envía por WhatsApp o PDF; impresión térmica de 58/80 mm opcional.
- WhatsApp: solo enlaces `wa.me` con mensajes prellenados desde plantillas editables. Nada de bots no oficiales.
- Personal de Agualivery: 3 (2 choferes y 1 en el llenadero). Delivery en turnos de mañana y tarde, en Valencia, Naguanagua y zonas cercanas (editable).

## Diseño (no debe parecer hecho con IA)

Referencias: Linear, Stripe Dashboard, Shopify Admin.
- Fuente de verdad: el lienzo "ERP Agualivery · Sistema de diseño" en Claude (https://claude.ai/artifact/EmV2QjcvpR6uZ83e35WY5M). Los tokens viven solo en `src/index.css`; el código usa nombres, nunca valores sueltos.
- Prohibido: degradados, glassmorphism, emojis como iconos, fondos con manchas de color, frases tipo "100 % garantizado". Sombras solo e1 (tarjeta) y e2 (modal, barra inferior).
- Tema claro por defecto (fondo `#F3F5F9`, tarjetas blancas, texto `#0E1525`, bordes `#E3E7EF`) y tema oscuro (fondo `#0B0D12`); el usuario elige Claro / Oscuro / Automático.
- UN color de acción: azul `#2450E6` (`#5B82FF` en oscuro). Un solo botón primario por pantalla.
- Colores de módulo solo para identificar (icono, chip, tarjeta destacada): ventas azul, pedidos `#0E7C86`, inventario/agua `#6B4FD8`, clientes `#BE2F6E`, caja `#3F4A5E`.
- Estados siempre con texto: éxito `#1A7A44`, pendiente `#8A5200`, error `#B42328`, en proceso `#1D44C8` (sobre su fondo suave).
- Tipografía Plus Jakarta Sans con números tabulares (montos también); monoespaciada solo para referencias, PIN y la nota de entrega.
- Radios 8 / 12 / 16 / 24 px (chips, botones y campos, tarjetas, paneles). Controles de 44 px o más. Espaciado en base 4.
- Jerarquía N1 Pulso (máx. 4 KPI, solo la primera destacada) → N2 Acción → N3 Análisis → N4 Detalle. Tablas pasan a tarjetas en móvil.
- Iconos Lucide, un solo set de línea.
- POS: botones grandes, atajos F1–F9, total siempre visible, cobrar con Enter. Venta típica en menos de 15 segundos.
- Panel del dueño pensado para el teléfono primero.
- Animaciones de 150 ms o menos. Esqueletos de carga. Errores en español claro.

## Fases

0. Fundaciones: proyecto Vite, Supabase local y remoto, tablas de empresa, módulos, perfiles y roles, RLS, sistema de diseño, despliegue en Cloudflare Pages, respaldo diario.
1. POS + inventario de agua: productos, precios, tasa BCV, tanques, recetas, POS con PIN, nota de entrega.
2. Caja y control: turnos, cierres, verificación de pago móvil, QR, panel y reportes, auditoría.
3. Web y despacho: portal del cliente, Kanban, manifiesto, vista del repartidor, plantillas de WhatsApp, recordatorio de recompra.
4. Listo para vender: panel superadmin, asistente de alta, empresa demo con datos ficticios.

## Forma de trabajar

- Avanzar por fases; no empezar una fase sin cerrar la anterior.
- Antes de cambios grandes, explicar el plan en pocas líneas.
- Hacer commit y push a GitHub al terminar cada tarea (mensajes claros en inglés).
- Escribir pruebas para las RPC críticas (ventas, descuento de agua, cierre de caja).
- Explicar en español sencillo lo que se hizo: el dueño del proyecto está aprendiendo.
