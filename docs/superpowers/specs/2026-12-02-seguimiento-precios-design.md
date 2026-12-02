# Seguimiento de precios de proveedores — Diseño

**Fecha:** 2026-12-02
**Fase:** 4, segunda mitad (parte 2 de 2 de recomendaciones de compra)
**Rama:** `seguimiento-precios`

## Objetivo

Seguir los precios de repuestos en páginas de proveedores (empezando por
[UnionTools](https://www.uniontools.com.ar/)) y en cualquier página que el usuario
pegue, guardar el historial y avisar cuando algo sube. Los productos se pueden
relacionar a mano con artículos del stock para compararlos con lo que se pagó y para
que las recomendaciones de compra usen ese precio.

## Fuera de alcance

- Relación automática (IA) entre productos de las páginas y artículos del stock.
- Leer páginas siguientes de un listado (solo se lee la página del link).
- Páginas que exigen iniciar sesión.
- Tareas programadas en un servidor (la app corre en la compu).

## Lo que se verificó de UnionTools

- Precios visibles sin iniciar sesión, en ARS.
- Las fichas (`/producto/{slug}`) traen `product:price:amount`, `product:price:currency`,
  `og:price:amount` y `og:title` en el HTML. Ej.: Batería AmpSentrix Core iPhone 13 →
  31600 ARS.
- Búsqueda: `/buscar?q=…` (redirige a `/productos?q=…`), lista los primeros 30.
- `robots.txt` permite todo salvo `/api/`, `/admin/`, `/cuenta/`, `/checkout`,
  `/carrito`, `/pedido-ok`. Sin crawl-delay ni bloqueos.

## Pantalla `/precios` (nuevo ítem "Precios" en el menú)

1. **Agregar link**: URL + tipo (**producto** / **tienda o búsqueda**). Para un producto,
   artículo del stock opcional. Se lee al agregarlo; si falla: "No se pudo leer el
   precio de esta página" con el motivo.
2. **Avisos de suba**: productos cuyo precio actual es mayor que el anterior y cambió en los
   últimos 7 días: producto, tienda, precio anterior → nuevo, porcentaje; si está
   relacionado, la última compra propia del artículo.
3. **Productos seguidos**, agrupados por link: nombre, precio actual, variación,
   artículo relacionado (selector para cambiarlo), link a la página, historial
   desplegable. "Dejar de seguir" por link. Productos que no aparecieron en la última
   revisión de un listado se marcan como tales.

Encabezado con la última revisión y botón **Revisar ahora**. Al abrir la página, si la
última revisión tiene más de un día (o nunca hubo), revisa sola ("Revisando precios…").

En **Recomendaciones**, los artículos relacionados muestran el precio actual en la
tienda (el más barato si hay varios) y Gemini lo recibe como dato.

## Datos — migración `0009_seguimiento_precios.sql`

- `price_sources`: `id`, `url` (única), `kind` (`product` | `list`), `last_checked_at`,
  `last_error`, `created_at`.
- `tracked_products`: `id`, `source_id` (FK cascade), `url`, `name`, `currency`,
  `current_price`, `previous_price`, `price_changed_at`, `article_id` (FK a artículos, `on delete set null`),
  `last_seen_at`, `created_at`; única (`source_id`, `url`).
- `price_readings`: `id`, `product_id` (FK cascade), `price`, `currency`, `read_at`.
  Una fila la primera vez y cada vez que el precio cambia.

RLS como el resto: acceso total para `authenticated`.

## Lectura de una página

1. Descarga con timeout de 15 s y un User-Agent genérico (sin datos del usuario).
2. Revisa `robots.txt` del sitio: si la ruta está prohibida para `*`, no la lee y lo
   informa como error.
3. **Producto**: precio y moneda de `product:price:*` / `og:price:*` o de JSON-LD
   (`Product` → `offers.price`); nombre de `og:title` o `<title>`. Si no hay datos
   estructurados, Gemini lee el texto de la página y devuelve nombre, precio y moneda.
4. **Tienda o búsqueda**: la página se convierte a texto conservando los links
   (`texto [url]`), truncada, y Gemini devuelve los productos (nombre, precio, moneda,
   URL absoluta).
5. Comparación con lo guardado: precio distinto → `previous_price` = el anterior,
   `current_price` = nuevo, fila en `price_readings`. Producto nuevo → se crea con su
   primera lectura. Producto de listado que no aparece → no se borra (queda con su
   `last_seen_at` viejo).

**Revisión diaria**: recorre los links en orden, con una pausa entre páginas del mismo
sitio; el error de un link se guarda en `last_error` y no frena a los demás.

## Archivos

| Archivo | Responsabilidad |
|---|---|
| `supabase/migrations/0009_seguimiento_precios.sql` | Tablas y RLS |
| `src/lib/prices/html.ts` (+ test) | Precio de etiquetas/JSON-LD, título, texto con links |
| `src/lib/prices/robots.ts` (+ test) | ¿La ruta está permitida? |
| `src/lib/prices/changes.ts` (+ test) | Comparar lecturas, avisos de suba, vigencia diaria |
| `src/lib/ai/gemini/read-prices.ts` | Gemini: producto sin etiquetas y listados |
| `src/lib/services/prices.ts` | Descargar, leer, guardar, listar, relacionar |
| `src/app/(app)/precios/actions.ts` | Agregar, revisar, relacionar, dejar de seguir |
| `src/app/(app)/precios/page.tsx` + `src/components/prices/*` | Pantalla |
| `src/lib/recommendations/*`, `src/lib/services/recommendations.ts` | Precio de tienda en recomendaciones |
| `src/app/(app)/layout.tsx` | Ítem "Precios" en el menú |

## Tests

vitest sobre funciones puras: precio desde etiquetas y JSON-LD (con el HTML de
UnionTools como ejemplo), texto con links, reglas de `robots.txt`, detección de cambios
y subas, vigencia diaria, precio de tienda en las recomendaciones. Gemini y la descarga
se prueban en la app.
