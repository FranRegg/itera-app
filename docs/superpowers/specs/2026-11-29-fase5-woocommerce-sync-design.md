# Fase 5 — Sincronización de precio/catálogo con WooCommerce (outbound)

**Fecha:** 2026-11-29
**Estado:** Aprobado
**Depende de:** Fase 1 (esquema base, módulo Stock) — ya construida.

## 1. Contexto

ITera ya tiene una tienda WooCommerce/WordPress en producción
(`https://iterarg.com/tienda-itera/`) con productos reales cargados. El sitio
es un **catálogo**, no un e-commerce con checkout: cada producto muestra
nombre, precio, descripción, galería de fotos y categoría, con un botón
"Contáctanos" que redirige a WhatsApp — no hay carrito ni pago online.

Por eso esta fase **no incluye** recepción de pedidos ni webhooks de
WooCommerce (quedó descartado en el brainstorming: no hay `order.created`
que recibir). El alcance es exclusivamente **outbound**: mantener el precio
y la existencia de los productos marcados para venta web sincronizados
desde la webapp hacia WooCommerce. Las ventas reales (mostrador, WhatsApp)
se siguen cargando a mano en Trabajos/Stock como en las demás fases; esta
integración no lee ni escribe `stock_movements`.

## 2. Esquema — columnas nuevas en `articles`

| columna | tipo | uso |
|---|---|---|
| `sell_online` | boolean, default false | flag "Vender en la web" |
| `sale_price` | numeric, nullable | precio de venta al público (no existía antes; solo había costo de compra) |
| `sale_price_currency` | text (`ARS`/`USD`), nullable | moneda del precio de venta |
| `description` | text, nullable | texto libre para la ficha del producto en WooCommerce |
| `image_path` | text, nullable | ruta del archivo en el bucket `product-images` |
| `wc_category_id` | integer, nullable | id de categoría de WooCommerce elegida |
| `woocommerce_product_id` | integer, nullable | id del producto en WooCommerce, una vez vinculado/creado |
| `wc_sync_status` | text (`pending`/`synced`/`error`), default `pending` | estado del último intento de sync |
| `wc_sync_error` | text, nullable | mensaje del último error, si lo hubo |
| `wc_last_synced_at` | timestamptz, nullable | marca de tiempo del último sync exitoso |

**Storage:** nuevo bucket **`product-images`**, público (a diferencia de
`invoices`, que es privado) — WooCommerce necesita poder descargar la foto
por URL pública para copiarla a su media library.

## 3. Arquitectura

```
src/lib/woocommerce/
├── client.ts      cliente @woocommerce/woocommerce-rest-api, creado desde
│                  WC_URL / WC_CONSUMER_KEY / WC_CONSUMER_SECRET (env)
├── categories.ts  listCategories() — GET /products/categories, para poblar
│                  el <select> del formulario en vivo (sin cachear en DB)
└── sync.ts        publishArticle(articleId) — toda la lógica de alta/
                   match/update descrita abajo
```

### Flujo de `publishArticle(articleId)`

Corre de forma síncrona dentro de la Server Action que guarda el formulario
"Venta online" (no hay cola ni worker — volumen y cantidad de usuarios no
lo justifican; YAGNI).

1. Si `image_path` cambió: subir el archivo a Supabase Storage
   (`product-images/articles/{article_id}/{timestamp}-{filename}`) y
   obtener su URL pública.
2. Si el artículo **ya tiene** `woocommerce_product_id`:
   `PUT /products/{id}` con `regular_price`, `description`,
   `categories: [{id}]`, `images: [{src}]` (los campos que cambiaron).
3. Si **no tiene** vínculo todavía:
   - `GET /products?sku={sku}` (solo si el artículo tiene SKU cargado).
     - Si WooCommerce devuelve un match → se guarda ese `id` como
       `woocommerce_product_id` y se continúa como el punto 2 (update).
     - Si no hay match (o no hay SKU) → `POST /products` con nombre,
       SKU, precio, descripción, categoría e imagen. Se guarda el `id`
       que devuelve WooCommerce.
4. Se actualiza `wc_sync_status` = `synced`, `wc_last_synced_at` = ahora,
   `wc_sync_error` = null.
5. Si cualquier llamada a la API falla (red, credenciales, WooCommerce
   caído): se guarda `wc_sync_status` = `error` y el mensaje en
   `wc_sync_error`. El resto de los datos del artículo (precio, flag,
   descripción) se guardan igual en la webapp — un fallo de WooCommerce
   nunca bloquea el guardado local.

### Desactivar "Vender en la web"

No se borra ni se oculta el producto en WooCommerce (eso se hace a mano
desde WordPress si corresponde). Solo se deja de empujar futuros cambios
de precio/datos para ese artículo; `woocommerce_product_id` se conserva
por si se vuelve a activar más adelante (evita crear un duplicado).

### Stock

No se sincroniza. La tienda no maneja disponibilidad (es catálogo +
WhatsApp), así que un artículo sin stock sigue visible en la web hasta que
alguien lo saque manualmente — decisión explícita del dueño en el
brainstorming, no un olvido.

## 4. UI

En la ficha de artículo (`/stock/[id]`), nueva sección **"Venta online"**:

- Checkbox **Vender en la web**
- **Precio de venta** + moneda (obligatorio para publicar)
- **Descripción** (textarea, opcional)
- **Categoría WooCommerce** — `<select>` poblado en vivo desde
  `listCategories()` al abrir el formulario (opcional)
- **Foto** — input de archivo (opcional)
- Botón **"Guardar y publicar"** → guarda los campos del artículo y corre
  `publishArticle()`
- **Badge de estado**: *Sincronizado* (verde) / *Pendiente* (gris) /
  *Error: `<wc_sync_error>`* (rojo, con botón **"Reintentar sync"** que
  vuelve a correr `publishArticle()` sin tocar el resto del formulario)
- Si `woocommerce_product_id` existe: link **"Ver en la tienda →"**
  apuntando a la URL del producto en `iterarg.com/tienda-itera/`

## 5. Variables de entorno nuevas

```
WC_URL=https://iterarg.com
WC_CONSUMER_KEY=
WC_CONSUMER_SECRET=
```

Se generan en WordPress: *WooCommerce → Ajustes → Avanzado → REST API →
Agregar clave*, con permisos **Lectura/Escritura**. Se documentan en
`.env.example`.

## 6. Fuera de alcance

- Webhooks de pedidos (`order.created`/`order.updated`) — no aplica, la
  tienda no procesa pedidos online.
- Sincronización de stock/disponibilidad.
- Sincronización inbound (WooCommerce → webapp) de ningún tipo.
- Edición de productos ya existentes en WooCommerce que no tengan un
  artículo local vinculado (esos se siguen manejando 100% desde WordPress).
