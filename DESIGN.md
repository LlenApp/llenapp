# DESIGN.md — Sistema Visual y Hoja de Ruta de Producto (LlenApp)

> Combina las referencias visuales del proyecto (Bento Grid simétrico, Workly sidebar colapsable, Forma AI pricing glow, obsidiana + Azul `#2F7DFF`) con las recomendaciones útiles del Deep Research, manteniendo intactos el nombre **LlenApp**, los logos `[ll]enapp` y la tipografía (`Bricolage Grotesque`, `Inter`, `JetBrains Mono`).

---

## 1. Dirección Visual Unificada (v1.00)
- **Atmósfera**: Fondo obsidiana/azul noche (`#0B0F19` – `#141824`), tarjetas (`#111622` – `#1B1E24`) con bordes finos translúcidos (`1px`), resplandor sutil en **Azul Llenado (`#2F7DFF`)** y contraste limpio en Marfil (`#F5F3EC`) / Piedra (`#B9B7AE`). Modo claro disponible como alternativa.
- **Íconos**: Lineales, minimalistas y redondeados (`lucide-react`).
- **Principio**: Cero colores arcoíris por módulo, cero "estética genérica de IA". Color reservado para acción primaria (`#2F7DFF`) y estados operativos (verde activo/conciliado, ámbar aviso/por vencer, rojo suspendido/error).

---

## 2. Qué se toma del Deep Research y qué se descarta

### Se implementa en v1.00
1. **Control (`control.llenapp.com`) — Master–Detail + Bento Simétrico**:
   - Barra superior flotante tipo píldora (`Empresas` · `Base de datos`, tema, `+ Nueva empresa`, `Salir`).
   - Bento superior: Empresas totales, Licencias activas, Por vencer/Pausadas, **MRR estimado** (Básico/Pro) y Volumen 30d + Respaldo JSON.
   - Panel inferior **Master–Detail** (lista de plantas a la izquierda con buscador + filtros píldora; ficha completa a la derecha):
     - **Resumen**: comparativa **7d vs 30d**, ticket promedio, % participación y **Salud de Cuenta (0–100 Verde/Ámbar/Rojo)** según actividad real (ventas recientes, tasa BCV al día, miembros activos y licencia).
     - **Licencia y Plan**: botones rápidos **"Aplicar Plan Básico"** / **"Aplicar Plan Pro"** + switches individuales de cortesía + estado/vencimiento.
     - **Clientes de esa planta** (solo lectura): visibilidad de cuántos clientes tiene la planta y sus principales compradores.
     - **Consumo técnico**, **Equipo/Dueño** y **Zona de riesgo** (`Reiniciar datos` / `Eliminar empresa`).
2. **Panel del Llenadero (`/panel/*`) — Sidebar Colapsable + Dashboard Bento**:
   - **Sidebar colapsable** (modo abierto con texto / modo cerrado solo íconos, guardado en `localStorage`), buscador rápido de módulos (`Ctrl+K`), ítem activo con glow azul lateral (estilo *Workly*), y tarjeta **"Pasar a Plan Pro"** abajo cuando la planta esté en Plan Básico.
   - **Dashboard**: 4 KPIs simétricos + **gráfica limpia de ventas 7 días** (`#2F7DFF`) + alertas accionables + tanques verticales (**Agua filtrada** y **Agua cruda**).
3. **Landing (`llenapp.com`)**:
   - Hero con **visor interactivo por pestañas** (*POS en planta* · *Tanques y BCV* · *Portal web*).
   - Sección de **Planes** con resplandor azul `#2F7DFF`, título editorial grande, tarjetas translúcidas `rounded-3xl`, **Plan Pro** destacado y botones píldora.
   - **FAQ real** (offline, BCV, documento no fiscal, WhatsApp) + modal **"Solicitar activación / demo"**.
4. **Portal (`/:slug`) y POS (`/pos`)**:
   - Alineados a la misma paleta obsidiana + `#2F7DFF` y tarjetas Bento nítidas.

### Se descarta (no aplica a LlenApp)
- Tablas tipo Excel de alta densidad en Control (se usa Master–Detail + Bento).
- Facturación fiscal SENIAT / SNAT 2024-000102 / IGTF (LlenApp es **ERP operativo NO FISCAL**).
- Stripe Connect, dunning con tarjetas internacionales, multi-país/GLP/diésel y APIs bancarias automáticas sin contrato jurídico.

---

## 3. Versionado del Producto
- **v1.00 (Meta hoy — listo para primera planta mañana)**: Rediseño visual completo unificado (Landing + Control Master–Detail + Panel Sidebar colapsable + Portal/POS) + Salud de cuenta + 7d vs 30d + gráfica 7d + clientes por planta en Control.
- **v1.01 (Siguiente)**: Reporte de pago de mensualidades desde el panel del dueño + **Bot de Telegram** en vivo (`TELEGRAM_BOT_TOKEN`) + botón **"Aprobar +30 días"** en Control.
- **v1.02**: Impersonación auditada de soporte (solo lectura, 30 min, banner ámbar).
- **v1.10 (Cuando exista RIF jurídico + cuenta bancaria empresarial)**: Conciliación automática de Pago Móvil (P2C/C2P o agregador venezolano) y botones de pago nacionales.
