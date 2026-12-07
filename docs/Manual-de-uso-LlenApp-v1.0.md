# Manual de Uso y Operación — LlenApp v1.00

**Sistema administrativo, punto de venta y portal de pedidos para plantas purificadoras de agua y fábricas de hielo.**

- **Acceso principal:** `https://llenapp.com`
- **Inicio de sesión:** `https://llenapp.com/login`
- **Portal de pedidos para clientes:** `https://llenapp.com/<tu-planta>`
- **Consola Maestra (administración de plataforma):** `https://control.llenapp.com`
- **Soporte técnico:** `ayuda@llenapp.com`

> **Aviso importante:** LlenApp es un sistema operativo y administrativo **NO FISCAL**. Emite notas de entrega internas numeradas con código QR de verificación y la leyenda `"DOCUMENTO NO FISCAL"`. No sustituye máquinas fiscales ni imprentas autorizadas por el SENIAT.

---

## 1. Planes y Módulos del Sistema

| Característica | Plan Básico ($15/mes) | Plan Pro ($29/mes) |
|---|---|---|
| **Instalación inicial (pago único)** | $100 *(Lanzamiento: $50)* | $100 *(Lanzamiento: $50)* |
| **Punto de Venta en línea (POS) + Teclas F1–F9** | Incluido | Incluido |
| **Tasa BCV diaria automática y tasa manual** | Incluido | Incluido |
| **Notas de entrega con QR (`/v/[id]`) y WhatsApp** | Incluido | Incluido |
| **Inventario de Agua, Tanques, Cisterna y Recetas** | Incluido | Incluido |
| **Cajas registradoras, turnos y cierre ciego** | Incluido | Incluido |
| **Reportes y exportación a Excel (CSV)** | Incluido | Incluido |
| **Portal web público de pedidos (`/:slug`) y rastreo** | — | Incluido |
| **Pedidos, Despacho, Manifiesto y App Repartidor** | — | Incluido |
| **Directorio de Clientes, Botellones y Recompra** | — | Incluido |
| **Control de Calidad (TDS, pH, Cloro) y Mantenimiento** | — | Incluido |

Si tu planta opera con el Plan Básico, verás en la barra lateral la tarjeta **"Pasar a Plan Pro"** para solicitar la activación de pedidos web, reparto, clientes y calidad en cualquier momento.

---

## 2. Acceso, Instalación y Navegación

### 2.1 Ingreso al Sistema
1. Abre `https://llenapp.com/login` en Chrome o Edge.
2. Ingresa tu **correo** y **contraseña** asignados.
3. Si olvidaste tu clave, usa **"¿Olvidaste tu clave?"** para recibir un enlace de recuperación en `https://llenapp.com/recuperar`.

### 2.2 Instalar como App (PWA) y Acceso Directo en PC
- **En celular o navegador:** Pulsa **"Instalar app"** cuando aparezca en la barra superior o desde el menú del navegador (`Agregar a pantalla de inicio`).
- **En PC Windows:** Ejecuta el script `desktop/Instalar-LlenApp-PC.ps1` para crear accesos directos limpios en el Escritorio hacia el **Panel** y el **Punto de Venta**.

### 2.3 Navegación en el Panel (`AppShell`)
- **Barra lateral colapsable:** En computadora puedes contraer o expandir el menú lateral; el sistema recuerda tu preferencia.
- **Buscador rápido de módulos:** Escribe el nombre de cualquier sección (ej. *Tasa*, *Productos*, *Despacho*) en el buscador superior del menú lateral para saltar al instante.
- **Roles de acceso:**
  - **Dueño / Administrador (`owner` / `admin`):** Acceso completo al Panel (`/panel`), POS (`/pos`) y Reparto (`/reparto`).
  - **Vendedor (`seller`):** Acceso al POS (y a Reparto si tiene la marca *"También reparte"*).
  - **Estación (`station`):** Usuario exclusivo para la laptop/PC de mostrador; exige PIN de 4 dígitos de cada vendedor antes de cobrar.

---

## 3. Configuración Inicial de la Planta

Antes de abrir el mostrador por primera vez, completa estos 4 pasos en el Panel:

1. **Empresa (`/panel/empresa`):**
   - Registra el nombre comercial, razón social, RIF, teléfono y dirección que aparecerán en el encabezado de todas tus notas de entrega.
2. **Tasa del día (`/panel/tasa`):**
   - LlenApp sincroniza automáticamente la tasa oficial del BCV cada día hábil (los fines de semana rige la tasa del viernes anterior).
   - Si necesitas actualizar al momento, pulsa **"Sincronizar BCV"**, o fija una tasa manual temporal (puedes volver a BCV con un clic). Cada venta guarda congelada la tasa vigente en ese instante.
3. **Personal y PIN (`/panel/personal`):**
   - Crea a tus vendedores, administradores y repartidores.
   - Asigna un **PIN de 4 dígitos** a cada persona que cobre en el POS. Cada venta quedará registrada a nombre de quien ingresó su PIN.
4. **Cajas registradoras (`/panel/caja`):**
   - Crea al menos una caja (ej. *Mostrador 1*) con **"Nueva caja"** para poder abrir turnos en el POS.

---

## 4. Productos, Presentaciones y Recetas de Agua

En **`/panel/productos`** administras todo lo que vendes en mostrador y en el portal web:

1. **Crear o editar producto:**
   - **Nombre y Precio ($):** El precio en Bolívares se calcula automáticamente según la tasa del día.
   - **Etiqueta (presentación):** Usa los botones rápidos (*botellón 19L*, *unidad*, *bolsa 5kg*, *sifón 5L*, *garrafa 10L*, *caja*) o escribe una presentación personalizada. Esto ayuda al cliente y al vendedor a identificar exactamente qué se vende.
   - **Atajo (`F1`–`F9`):** Asigna teclas rápidas a los productos más vendidos para cobrar en segundos desde el teclado del POS.
   - **Existencia:** Elige *No lleva (recargas)* si es recarga de agua, o *Por unidad* si manejas inventario físico (ej. botellones nuevos, tapas, bolsas de hielo).
2. **Agua (Receta / BOM):**
   - Activa **"Sí, se descuenta al vender"** para recargas en mostrador (ej. `19` litros por recarga) o **"Al producir"** para lotes de hielo/embotellado (`1 kg de hielo = 1 L`).
   - Marca **"Aplicar merma por recarga"** si deseas contabilizar la pérdida natural de lavado/enjuague.
3. **Portal web y Archivo:**
   - Marca **"Se puede pedir por la web"** para que aparezca en `llenapp.com/<tu-planta>` (Plan Pro).
   - Si eliminas un producto que ya tiene ventas históricas, LlenApp lo archiva automáticamente para proteger tus reportes. Puedes verlo activando **"Ver archivados"** y recuperarlo en cualquier momento con el botón **"Desarchivar"**.

---

## 5. Control de Agua y Producción (`/panel/agua`)

Visualiza en tiempo real el nivel en litros de tus **tanques de agua cruda** y **tanques de agua filtrada** con barras de capacidad:
- **Cisterna:** Registra la llegada de camiones cisterna sumando litros al tanque de agua cruda seleccionado.
- **Filtrar:** Transfiere litros desde un tanque de agua cruda hacia un tanque de agua filtrada.
- **Producir:** Registra la producción de artículos con receta *"Al producir"* (ej. bolsas de hielo), descontando agua filtrada y sumando stock terminado.
- **Medir / Ajustar nivel:** Si mides físicamente un tanque con regla o flotante, usa el ícono de gota para ajustar el nivel real sin perder trazabilidad.

---

## 6. Caja y Turnos (`/panel/caja`)

1. **Abrir turno:** Antes de cobrar en el POS, abre un turno en una caja activa indicando el fondo inicial en efectivo ($ y Bs).
2. **Movimientos de caja:** Registra entradas o salidas de efectivo (ej. pago a proveedor, cambio de billetes, retiro parcial) con motivo obligatorio.
3. **Cierre ciego de turno:** Al finalizar la jornada, el cajero cuenta físicamente el efectivo en caja (USD y Bs) e ingresa los montos **sin ver previamente el esperado**. Al confirmar, el sistema calcula cualquier diferencia y registra el cierre en el historial exportable a CSV.

---

## 7. Punto de Venta — POS (`/pos`)

<!-- DIAGRAM:POS_KEYS -->

Diseñado para cobrar rápido en mostrador, incluso si falla internet:
1. **Desbloqueo por PIN:** Si usas una estación compartida, el vendedor digita su PIN de 4 dígitos.
2. **Armar pedido:** Haz clic en los productos o presiona **`F1`–`F9`** en el teclado. Ajusta cantidades con `+` / `-`.
3. **Cobrar (`Cobrar` / `Enter`):**
   - Acepta **pagos mixtos** combinando Efectivo $, Efectivo Bs, Pago Móvil (con referencia) y USDT.
   - Calcula automáticamente el **vuelto en $ o en Bs**.
   - Opcionalmente vincula un cliente existente o nuevo.
4. **Conexión a internet.** El POS necesita conexión para validar el PIN y registrar la venta. Si una venta queda sin confirmar, recupera la conexión y pulsa **Reintentar** en la misma pantalla, sin cobrar otra vez. Si perdiste esa pantalla, pide al administrador que revise el historial antes de repetir la venta. La nota aparece cuando el servidor la entrega.
5. **Nota de Entrega y QR:** Al finalizar, puedes imprimir en tickera térmica (**58 mm / 80 mm**), guardar en PDF o enviar por **WhatsApp** con el enlace de verificación `/v/[id]`.

---

## 8. Operación a Domicilio — Plan Pro

<!-- DIAGRAM:FLOW_PRO -->

### 8.1 Configuración de Despacho (`/panel/pedidos` · Configuración)
- **Zonas de reparto:** Define sectores o urbanizaciones habilitadas.
- **Turnos de entrega:** Ej. *Mañana*, *Tarde*.
- **Datos de Pago Móvil:** Banco, teléfono y cédula/RIF visibles para el cliente al confirmar su pedido.
- **Plantillas de WhatsApp:** Personaliza los mensajes automáticos con variables (`{nombre}`, `{numero}`, `{total}`, `{link}`).

### 8.2 Portal Público del Cliente (`llenapp.com/<tu-planta>`)
- Tus clientes entran sin crear cuenta ni contraseña (pueden escanear el QR del póster generado en el Panel).
- Seleccionan productos, ingresan su teléfono venezolano (`0412...` / `+58...` normalizado automáticamente), dirección, zona (o **"Otra zona"** escribiendo su sector) y turno.
- Al enviar el pedido, reciben un enlace en vivo (`/pedido/<id>`) donde ven el estado paso a paso y pueden reportar su referencia de Pago Móvil.

### 8.3 Gestión de Pedidos, Pago Móvil y Reparto
- **Pedidos (`/panel/pedidos`):** Filtra por estado (*Nuevos*, *En ruta*, *Entregados*, *Cancelados*). Crea pedidos telefónicos rápidos con **"Nuevo pedido"**.
- **Pago Móvil (`/panel/pagos`):** Revisa los comprobantes reportados por los clientes y márcalos como **Llegó** (verificado) o **No llegó** (con nota).
- **Despacho (`/panel/despacho`) y Manifiesto:** Asigna pedidos a cada repartidor en el tablero e imprime el **Manifiesto de carga** para salir a ruta.
- **App del Repartidor (`/reparto`):** Vista optimizada para celular donde el motorizado ve sus entregas pendientes, llama o escribe por WhatsApp con 1 toque, cobra el saldo al llegar y registra los botellones vacíos devueltos.

---

## 9. Clientes, Calidad, Reportes y Auditoría

- **Clientes (`/panel/clientes`):** Consulta historial de compras, botellones prestados afuera (*"botellones nuestros"*), clientes que dejaron de comprar y recordatorios de clientes que **"Tocan hoy"** para escribirles por WhatsApp.
- **Calidad (`/panel/calidad`):** Registra mediciones de **TDS (ppm)**, **pH** y **Cloro libre (ppm)** por punto de muestreo (con alertas automáticas fuera de rango) y lleva el control de tareas periódicas (cambio de filtros, lavado de tanques, lámpara UV).
- **Reportes (`/panel/reportes`):** Filtra por hoy, ayer, últimos 7 días, mes o rango personalizado. Visualiza totales en $, Bs, litros vendidos, desglose por forma de pago, producto y vendedor, con descarga directa a **CSV / Excel**.
- **Auditoría (`/panel/auditoria`):** Historial inmutable de los últimos 100 cambios críticos realizados en el sistema (quién cambió qué y cuándo).

---

## 10. Consola Maestra (`https://control.llenapp.com`)

Exclusiva para el administrador de la plataforma LlenApp:
- **Vista Master–Detail:** Lista de plantas con filtros (*Todas*, *Activas*, *Por revisar*, *Suspendidas*) y panel de detalle con **Score de Salud (0–100)** y **MRR estimado**.
- **Alta en 4 pasos:** Crea una empresa nueva, su usuario dueño, asigna Plan Básico o Pro y carga opcionalmente productos iniciales de llenadero.
- **Accesos directos:** Botón **Centro de empresa** (abre `/login`) y **Portal pedidos** (abre `/:slug`).
- **Gestión de Plan:** Cambia entre Plan Básico y Plan Pro en 1 clic, suspende/reactiva acceso o resetea datos de prueba.
