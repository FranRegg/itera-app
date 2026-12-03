# Precios automáticos de accesorios — Diseño

**Fecha:** 2026-12-03
**Etapa:** 1 de 3 del proyecto "carga y precios de la web"
(2: tecnología asistida con precios de competencia · 3: productos nuevos con IA).

## Problema

Los precios de venta se cargan a mano por artículo y se suben a WooCommerce solo al guardar la
sección "Venta online". Cuando sube el dólar o el costo, nadie los revisa y la web queda vieja.

## Objetivo

Los accesorios toman su precio de una fórmula (costo + margen) que se recalcula sola y se sube a
la web. La tecnología (iPhone, iPad, MacBook) sigue con precio manual; se trata en la etapa 2.

## Regla de precio

Un artículo tiene **precio automático** si tiene margen efectivo:
`margen efectivo = articles.margin_pct ?? categories.margin_pct`. Si ninguno está cargado, el
precio es **manual** (comportamiento actual).

```
costo_ars = last_cost_currency == 'USD' ? last_cost_amount × dólar_precios : last_cost_amount
precio    = redondear_arriba(costo_ars × (1 + margen/100), redondeo)
dólar_precios = blue venta del día + ajuste   (ej. 1710 + 20 = 1730)
```

- `redondeo` por defecto 1000 (siempre hacia arriba: 33.001 → 34.000).
- Sin `last_cost_amount`: no se calcula; el artículo figura en "sin costo".
- El precio se guarda en `sale_price` con `sale_price_currency = 'ARS'`.
- La función de cálculo es pura (`src/lib/pricing/`) y se testea con vitest.

## Cotización

- Hoy la app guarda solo el dólar **oficial** (`exchange_rates`, dolarapi.com `/oficial`).
  Se agregan `blue_buy` y `blue_sell` (nullable) a `exchange_rates`, leídos de
  dolarapi.com `/v1/dolares/blue` al pedir la cotización del día.
- **Sin blue real del día no hay recálculo automático.** El fallback actual (1000) no se usa
  para precios; el recálculo se saltea y queda el aviso "no se pudo obtener el dólar blue".

## Datos (migración `0013`)

- `categories.margin_pct numeric null check (margin_pct >= 0)`.
- `articles.margin_pct numeric null check (margin_pct >= 0)`.
- `exchange_rates.blue_buy numeric null`, `exchange_rates.blue_sell numeric null`.
- Tabla `pricing_settings` de una sola fila (`id boolean primary key default true check (id)`):
  `blue_offset numeric not null default 20`, `rounding numeric not null default 1000`,
  `last_run_at timestamptz`, `last_run_summary jsonb` (blue usado, dólar final, recalculados,
  subidos a la web, errores). RLS igual que el resto: `authenticated` acceso total.

## Recálculo (`recalculateAutoPrices()`)

Servicio de servidor que:
1. Obtiene la cotización del día con blue; si no hay blue, guarda el resumen con error y sale.
2. Calcula el precio de cada artículo activo con margen efectivo.
3. Actualiza `sale_price` solo donde cambió.
4. Para los que cambiaron y tienen `sell_online = true`, llama a `publishArticle` (sync
   WooCommerce existente), uno por uno; un error en uno no frena al resto (queda en
   `wc_sync_status = 'error'` como hoy).
5. Guarda `last_run_at` y `last_run_summary`.

**Cuándo corre:**
- **Al abrir la app, una vez por día**: componente cliente en el layout, mismo patrón que el
  chequeo de precios de proveedores (`autoStart` si `last_run_at` no es de hoy en Argentina).
  Usa el indicador del logo (`SyncStatusProvider`) mientras corre.
- **Al confirmar una factura** (después de `confirmInvoice`).
- **Al guardar márgenes o ajustes** en la pantalla de Márgenes.
- Botón "Recalcular ahora" en la pantalla de Márgenes.

## Categorías sugeridas por IA

- Botón "Sugerir categorías" en la pantalla de Márgenes, para artículos activos sin categoría.
- Gemini (cliente ya usado en facturas) recibe los nombres y la lista de categorías existentes;
  devuelve JSON `{ articleId, category }` y puede proponer categorías nuevas.
- Se muestra una lista editable (artículo → categoría sugerida, con `<select>`); al confirmar se
  crean las categorías nuevas y se asignan. Nada se guarda sin confirmar.

## Pantallas

- **Precios → pestaña "Márgenes"** (la página `/precios` pasa a tener pestañas "Proveedores" y
  "Márgenes"):
  - Ajuste sobre el blue y redondeo (editables).
  - Tabla de categorías: nombre, margen (vacío = manual), cantidad de artículos.
  - Última actualización: fecha, blue → dólar usado, recalculados, subidos, errores.
  - Lista "Sin costo" (con margen pero sin último costo).
  - Botones "Recalcular ahora" y "Sugerir categorías".
- **Ficha del artículo, sección "Venta online"**:
  - Campo "Margen propio (%)" opcional.
  - Si tiene margen efectivo: precio de venta de solo lectura con el detalle
    ("Precio automático: $34.000 · costo USD 20 × 1,6 × $1.730"). Si no: como hoy.

## Fuera de alcance

- Precios de competencia, recordatorios y carga masiva de tecnología (etapa 2).
- Alta de productos nuevos con IA e imágenes (etapa 3).
- Tareas programadas en un servidor (la app corre en la compu).
- Historial de precios de venta.

## Verificación

- Tests de la fórmula: USD/ARS, redondeo hacia arriba, margen propio sobre el de categoría,
  sin costo, sin margen.
- Tests de "¿toca recalcular hoy?".
- Prueba manual: cargar margen a una categoría, recalcular, ver el precio en la ficha y en la
  web; repetir con otro ajuste del dólar.
