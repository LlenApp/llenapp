# DESIGN.md · Identidad LlenApp 2.1

**Versión 2.1 · 14 dic 2026.** Esta es la fuente única de la marca LlenApp para la app, el landing, las redes, los flyers, los documentos y el papel. Si algo de otro archivo (por ejemplo el DESIGN.md antiguo del repo o el Manual 1.0 "Tinta, marfil y un solo azul") lo contradice, manda este.

Manual visual: https://claude.ai/artifact/AwwCjTVQUvQXqj2g2BuQWt

---

## 1. Concepto

El agua de noche, iluminada por un azul eléctrico. LlenApp se ve tech y seguro: fondos azul noche, un azul eléctrico que firma y un azul de agua que guía lo que se toca. Las cifras son grandes y se escriben en Bricolage.

## 2. Logo

- **Logotipo:** `[ll]enapp`. Las dos eles son tubos que se llenan: el izquierdo al 75 % y el derecho al 42 %. Va siempre en minúsculas y no se separa.
- **Construcción:** cada tubo mide 9,5 × 28, con radio 4,75 y borde 2,6. Entre tubos hay 4. El tubo es tan alto como la "l" de Bricolage (0,72 em) y se apoya en la línea base. Entre los tubos y "enapp" hay 0,06 em.
- **Área de respeto:** medio tubo libre en los cuatro lados.
- **Tamaño mínimo:** el logotipo, 96 px de ancho o 24 mm en papel. El ícono, 16 px.

| Versión | Tubos | Agua | Texto | Uso |
|---|---|---|---|---|
| `noche` | `#0B111D` | `#1553D6` | `#0B111D` | Fondos claros |
| `hielo` | `#F2F6FF` | `#2F7DFF` | `#F2F6FF` | Fondos oscuros y degradado Caudal |
| `blanco` | `#F2F6FF` | `#F2F6FF` | `#F2F6FF` | Sobre eléctrico, fotos y degradados intensos |
| `negro` | `#0B111D` | `#0B111D` | `#0B111D` | Una tinta, sellos y recibos térmicos |

### Reglas de los tubos
1. **Nunca se estiran.** Ni en flyers, ni en portadas, ni en la UI. La proporción alto/ancho es fija (28 : 9,5). Para llenar un formato se amplían y se recortan por un borde.
2. Su borde crece junto con el tubo (2,6 / 9,5 = 27 % del ancho). Un tubo grande con borde fino no vale.
3. Siempre van en pareja.
4. En el logo, el nivel del agua no cambia. Como elemento gráfico (patrones, indicadores), el nivel puede contar un dato.
5. El agua usa el azul original: `#2F7DFF` sobre oscuro y `#1553D6` sobre claro. Sobre eléctrico va el logo blanco.

## 3. Color

### 3.1 Marca
| Nombre | HEX | Uso |
|---|---|---|
| Eléctrico | `#1F3BFF` | La firma: portadas, fondos de marca, historias y momentos clave |
| Llenado | `#2F7DFF` | El agua: acción principal, enlaces y datos sobre oscuro |
| Profundo | `#1553D6` | El agua y la acción sobre fondo claro |
| Noche | `#0B111D` | Fondo de la app y texto sobre claro |
| Abismo | `#04070F` | Fondo de portadas y el inicio de Caudal |
| Hielo | `#F2F6FF` | Fondo claro y texto sobre oscuro |

**El azul claro (Cielo `#8DBBFF` y parecidos) queda fuera de la marca:** no va en texto, ni en agua, ni en degradados.

### 3.2 Neutros (interfaz)
| Token | HEX | Uso |
|---|---|---|
| `superficie` | `#121A29` | Tarjetas sobre Noche |
| `superficie-2` | `#172033` | Tarjeta elevada, hover |
| `borde` | `#24304A` | Líneas de 1 px |
| `niebla` | `#9AA6BC` | Texto secundario sobre oscuro |
| `pizarra` | `#4A5878` | Texto secundario sobre claro |
| `blanco` | `#FBFCFF` | Tarjetas sobre Hielo |

### 3.3 Estados (vivos, fondo sólido y texto blanco)
| Estado | Fondo | Texto sobre oscuro | Ejemplos |
|---|---|---|---|
| Éxito | `#00A85F` | `#2EE08A` | Entregado, pagado, conciliado |
| Aviso | `#E57200` | `#FFA53D` | Nuevo, por vencer, nivel bajo |
| Error | `#F0243F` | `#FF5C70` | Cancelado, rechazado, fuera de norma |
| Confirmado | `#009E9A` | `#2EE0D6` | Confirmado, en preparación |
| En camino | `#2F7DFF` | `#2F7DFF` | En camino, informativo |
| Neutro | `#4A5878` | `#9AA6BC` | Borrador, archivado |

- Las píldoras de estado llevan texto blanco en Inter 600, un degradado vertical apenas más claro arriba y un brillo interior de 1 px.
- Un estado siempre dice su nombre: nunca va solo con el color.

## 4. Degradados

| Nombre | Receta | Dónde |
|---|---|---|
| **Caudal** | Vertical `#04070F → #050B22 (55 %) → #0A1A8F`, con una franja de luz a −16°: `#1F3BFF` al 85 % muy difuso y `#2F7DFF` al 80 % encima, más un grano fino | Portadas, hero del landing, banners y posts |
| **Eléctrico** | `#1F3BFF` con un resplandor `#2F7DFF` abajo a la derecha y sombras `#0A1BB0` arriba a la izquierda, más grano | Historias, cierres ("Gracias"), lanzamientos y la cifra estrella |
| **Corriente** | 135°, `#1F3BFF → #2F7DFF` | KPI principal de la app, botones destacados y la tarjeta de precio |
| **Bruma** | `#F2F6FF` con manchas `#2F7DFF` y `#1F3BFF` muy difusas (18–28 %) | Documentos, presentaciones y piezas claras |
| **Noche** | `#0B111D` con un resplandor eléctrico abajo | Fondos de app y posts de producto |

**Regla:** usa un degradado por pantalla o pieza, como máximo. Nunca va detrás de texto pequeño, tablas o formularios.

## 5. Tipografía

| Rol | Fuente | Peso | Uso |
|---|---|---|---|
| Display | Bricolage Grotesque | 800 (700 en 20 px o menos), tracking −3 % | Titulares, cifras grandes y el logotipo |
| Texto | Inter | 400, 500 y 600 (700 en botones) | Interfaz y párrafos |
| Datos | JetBrains Mono | 400 y 500 | Montos en tablas, códigos, fechas y kickers en mayúsculas |

- Las cifras importantes ($312,40) van en Bricolage 800 y en grande. Es la voz de la marca.
- Usa `font-variant-numeric: tabular-nums` en tablas.

## 6. Forma

- **Radios:** botones y píldoras en 999 px, tarjetas de la app de 16 a 24 px, piezas y mockups de 28 a 40 px. El ícono de app lleva un radio del 23 % del lado.
- **Bordes:** 1 px `#24304A` sobre oscuro y `#D5DEF2` sobre claro.
- **Sombras:** solo en lo que flota (modales y tarjetas sobre degradado): `0 40px 80px -20px rgba(4,7,15,.55)`.
- **Grano:** Caudal y Eléctrico llevan un ruido fino al 7–9 %. Evita el bandeo y da textura.

## 7. Ícono de app

| Variante | Fondo | Agua | Uso |
|---|---|---|---|
| Noche (principal) | `#0B111D` | `#2F7DFF` | App, favicon y avatar |
| Eléctrico | `#1F3BFF` | blanco | Avatar alterno y campañas |
| Caudal | degradado Abismo → Eléctrico | `#2F7DFF` | Tiendas y lanzamientos |
| Hielo | `#FBFCFF` con borde | `#1553D6` | Fondos claros |
| 3D | cristal noche con base iluminada en eléctrico y tubos cromados | `#2F7DFF → #1F3BFF` | Lanzamientos, portadas de redes y presentaciones |

## 8. Elemento gráfico y flyers

- Usa los tubos del logo en su proporción, ampliados y recortados por un borde del formato.
- **Patrón "Niveles":** una retícula de pares de tubos pequeños con niveles distintos. Uno se resalta (borde Hielo y brillo) para contar algo.
- **Cifra estrella:** un monto o número en Bricolage 800 gigante, con una tarjeta Noche debajo.
- **Producto:** una tarjeta de la app (pedido o caja) flotando sobre Bruma o Eléctrico.
- El logo va arriba a la izquierda y `llenapp.com` abajo, en JetBrains Mono.
- Formatos: post de 1080 × 1350, historia de 1080 × 1920. Exporta al doble.

## 9. Voz

Clara, precisa y cercana. Usamos el tuteo. Las frases son cortas, con cifras exactas y la unidad a la vista.
- Sí: "Vendiste 128 botellones hoy."
- No: "Se registraron 128 transacciones exitosas."

## 10. Redes

| Red | Avatar | Portada |
|---|---|---|
| Instagram, TikTok, WhatsApp Business | `llenapp-avatar-noche-2160.png` | — |
| Facebook | avatar noche | `llenapp-facebook-portada-3280x1248.png` |
| X | avatar noche | `llenapp-x-encabezado-3000x1000.png` (el texto queda a la derecha del avatar) |
| LinkedIn | ícono noche cuadrado | `llenapp-linkedin-portada-2256x382.png` |
| YouTube | avatar noche | `llenapp-youtube-banner-2560x1440.png` (el texto está dentro del área segura central) |

Bio base: "Sistema para plantas purificadoras y embotelladoras de agua. Ventas, pedidos, reparto y caja en un solo lugar."

## 11. Tokens CSS

```css
:root {
  --abismo:#04070F; --noche:#0B111D; --superficie:#121A29; --superficie-2:#172033; --borde:#24304A;
  --electrico:#1F3BFF; --llenado:#2F7DFF; --profundo:#1553D6;
  --hielo:#F2F6FF; --blanco:#FBFCFF; --niebla:#9AA6BC; --pizarra:#4A5878;
  --exito:#00A85F; --aviso:#E57200; --error:#F0243F; --confirmado:#009E9A; --en-camino:#2F7DFF; --neutro:#4A5878;
  --exito-texto:#2EE08A; --aviso-texto:#FFA53D; --error-texto:#FF5C70; --confirmado-texto:#2EE0D6;
  --grad-corriente:linear-gradient(135deg,#1F3BFF 0%,#2F7DFF 100%);
  --grad-caudal-base:linear-gradient(180deg,#04070F 0%,#050B22 55%,#0A1A8F 100%);
  --radio-boton:999px; --radio-tarjeta:20px; --radio-pieza:32px;
  --font-display:'Bricolage Grotesque',system-ui,sans-serif; --font-texto:'Inter',system-ui,sans-serif; --font-datos:'JetBrains Mono',ui-monospace,monospace;
}
```

## 12. Archivos (carpeta `marca/v2`)

- `logos/svg` y `logos/png`: logotipo y tubos en noche, hielo, blanco y negro. Los SVG tienen el texto en curvas.
- `iconos/svg` y `iconos/png`: ícono noche, eléctrico, caudal y hielo a 2048 px, más el ícono 3D.
- `degradados`: Caudal, Eléctrico, Bruma y Noche en 4K horizontal y vertical, más Corriente.
- `redes/perfil`, `redes/portadas` y `redes/previews`: avatares, portadas a tamaño real y previews de cada red.
- `flyers`: 4 posts y 2 historias a 2× de resolución.
- `tokens.css`: los tokens de la sección 11.
