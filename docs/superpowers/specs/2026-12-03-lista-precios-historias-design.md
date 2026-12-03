# Lista de precios del proveedor → historias de Instagram — Diseño

**Fecha:** 2026-12-03

## Problema

El proveedor manda una imagen con la lista de equipos (iPhone usados) y su costo en USD. Hoy
se calcula a mano el precio de venta (+20 a +30 USD), se mira la competencia y se arma la
historia de Instagram en Canva. Es lento y se repite seguido.

## Objetivo

Subir la foto de la lista y obtener: las filas leídas por IA, el precio de venta sugerido según
la competencia (editable) y las historias 1080×1920 listas para descargar y subir, con el fondo
de la plantilla de Canva.

## Decisiones del usuario

- **Reemplaza "Importar Excel"** en el menú (la importación histórica de trabajos sale del menú;
  el código queda en git y se borra de la app).
- **Precio:** objetivo = competencia más barata − 10 USD, dentro de [costo + 20, costo + 30];
  sin competencia → costo + 25. Siempre se revisa y se puede editar antes de generar.
- Las listas son de **iPhone usados** (con batería y color); la comparación con la
  competencia es con **usados** del mismo modelo y almacenamiento.
- **Fila de la historia:** modelo, almacenamiento, batería, color, precio USD y pesos (blue del
  día + ajuste, redondeado a $1.000, como en la web).
- **Plantilla:** `Historia de Instagram Servicio Técnico Moderno Negro.jpg` (1080×1920, foto de
  un iPhone naranja aclarada, sin texto) como fondo.

## Lo que se verificó

- Ejemplo de lista (imagen): columnas Modelo (🔥 en destacados) · "128GB | 87% | NEGRO
  [| GARANTIA 10/2027]" · DOLAR ("u$d310", "u$d1.190") · PESOS. Filas sin precio
  ("INGRESANDO..") → se saltean.
- Competencia, usados disponibles: Rosario Norte `cond: "usado" | "openbox"` (`spec` "256 GB");
  iRosarioCentro `category: "usados-premium"`, `condition: "Usado"`, `battery`; Hutec
  `etiqueta: "Usado premium"`, eje "Versión: Bateria 88%" (respaldo, posiblemente
  desactualizado; nunca se lee su base). Hoy los parsers descartan los usados.
- Gemini `gemini-2.5-flash` lee imágenes en el plan gratuito del usuario (ya se usa para
  facturas y fotos).
- `ImageResponse` (`next/og`): JSX + flexbox → PNG; límite 500 KB de bundle; fuentes
  ttf/otf/woff; emoji por CDN (se evita: el 🔥 se dibuja con SVG).

## Datos (migración `0017_competencia_usados.sql`)

```sql
alter table public.competitor_prices
  add column condition text not null default 'new' check (condition in ('new', 'used'));
```
Los parsers devuelven además la condición; `readCompetitors` la guarda; las consultas de la
pestaña Tecnología y de productos nuevos filtran `condition = 'new'`.

## Regla de precio (pura, `src/lib/price-list/pricing.ts`)

```
min = costo + 20, max = costo + 30
si hay competencia (usados, mismo modelo y almacenamiento):
  objetivo = más barata − 10
  precio = clamp(objetivo, min, max)
si no: precio = costo + 25
redondeo a decena: hacia abajo si queda ≥ min; si no, hacia arriba (≤ max si es posible)
pesos = redondear hacia arriba a $1.000 (precio × dólar de precios del día)
```

## Lectura de la foto (`src/lib/ai/gemini/read-price-list.ts`)

Gemini en modo JSON: `{ items: [{ model, storage, battery, color, notes, costUsd, featured }] }`.
`parsePriceList` (puro) valida: costo > 0 (si no, se descarta la fila), almacenamiento con
`parseStorageGb`, batería 0–100 o null, `featured` si había 🔥. Familia por nombre (iPhone,
iPad, MacBook; otros quedan sin competencia → +25).

## Pantalla `/lista-precios` (reemplaza `/importar-excel`)

1. Zona para subir la imagen (JPG/PNG, hasta 10 MB) → "Leer lista".
2. Tabla editable: destacado (✓), modelo, almacenamiento, batería, color, notas, costo USD,
   competencia (más barata + nombre al pasar el mouse), precio USD (input), pesos (calculado),
   borrar fila. Botón "Recalcular precios" (vuelve a aplicar la regla a las filas sin precio
   editado a mano).
3. Título de la historia (default "Equipos disponibles") y "Generar historias": se muestran las
   historias (10 filas cada una) con botón "Descargar PNG" ("Historia 1 de 3").

## Historias (`src/app/lista-precios/historia/route.tsx`, POST → PNG)

- `ImageResponse` 1080×1920. Fondo: la plantilla, recomprimida a JPEG (~150 KB) en
  `src/assets/story-bg.jpg` y leída del disco como data URL. Logo `public/logo.png` (reducido).
- Arriba: logo, título y fecha. Filas: tarjetas blancas semitransparentes, esquinas
  redondeadas; izquierda modelo (negrita) y "128GB · Batería 87% · Negro"; derecha "US$ 330"
  grande y "$573.000"; destacados con borde naranja y 🔥 dibujado.
- Abajo: WhatsApp 341 305-5256 · @itera.soft · iterarg.com.
- Fuente: Geist (ttf) incluida en `src/assets/fonts/`.
- Datos de entrada validados en el servidor (máx. 12 filas, textos recortados).

## Fuera de alcance

- Publicar en Instagram automáticamente.
- Guardar el historial de listas.
- Cargar los equipos al stock o a la web.

## Verificación

- Tests: regla de precio (límites, −10, sin competencia, redondeo), `parsePriceList`
  (u$d1.190, filas sin precio, 🔥, garantía en notas), parsers de usados de las 3 tiendas,
  agrupado en historias de 10.
- Prueba manual con la lista de ejemplo: lectura, precios, historias descargadas y vistas en el
  celular.
