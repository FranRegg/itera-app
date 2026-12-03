# Productos nuevos de tecnología con IA — Diseño

**Fecha:** 2026-12-03
**Etapa:** 3 de 3 del proyecto "carga y precios de la web" (1: accesorios automáticos y
2: precios de tecnología con competencia — terminadas).

## Problema

Cuando sale un modelo nuevo (ej. iPhone 18) hay que cargarlo a mano en WooCommerce: producto
variable, atributos, variantes por almacenamiento y color, precios, descripción y fotos. Es
lento y por eso se posterga.

## Objetivo

Desde la app, escribir el modelo y obtener un borrador completo (datos buscados en la web por
la IA, precios sugeridos con la competencia, fotos elegidas por el usuario y estandarizadas)
que el usuario revisa y crea en WooCommerce como borrador o publicado.

## Decisiones del usuario

- **Fotos:** las elige y arrastra el usuario (proveedor, propias o la fuente que use). La app no
  busca ni descarga fotos, no les saca el fondo ni genera imágenes: solo las encuadra.
  Hallazgo: hoy las fotos de tecnología de la web son de publicaciones de MercadoLibre
  (`D_NQ_NP_2X_…-F.webp`); no se automatiza esa práctica.
- **Datos técnicos:** Gemini los busca en Google; se muestran las fuentes y el usuario revisa
  antes de publicar. La IA nunca publica sola.
- **Actualización (2026-12-03):** la búsqueda en Google de Gemini da 429 en el plan gratuito
  del usuario; leer una página (`urlContext`) sí funciona. Decisión: campo opcional "Link de la
  ficha técnica". Con link, Gemini lee esa página; sin link, intenta la búsqueda y, si el plan
  no la permite, pide el link. Si se activa la facturación, la búsqueda anda sin cambios.
- **Precios:** cada configuración viene precargada con el más bajo de la competencia (datos de
  la etapa 2), con el detalle por tienda; editable; vacío si nadie la tiene.

## Lo que se verificó

- Productos actuales (#1001 iPhone 17 Pro Max, #1210 iPad Air M4, #1183 MacBook Air M5 13"):
  producto variable, sin descripción corta, sin etiquetas, sin SKU, `manage_stock: false`,
  `instock`. Atributos globales: **Almacenamiento (id 1)**, **Color (id 4)**, **Condición
  (id 3, "Nuevo", no es de variación)**; **Display** es atributo local (`id 0`, ej. `11"`) y
  **RAM** local (ej. `16`). Cada variante tiene una imagen (la del color).
- Descripciones: primero datos clave ("Memoria RAM: 12 GB. …") y después destacados con título
  en mayúsculas ("CON LOS SUPERPODERES DEL CHIP M5 — …"). 130 a 1000 caracteres.
- `sharp` 0.35 ya está instalado (dependencia de Next): se agrega como dependencia directa.
- Bucket público de Supabase `product-images` ya existe (migración 0002) y se usa para fotos de
  artículos: WooCommerce puede descargar de su URL pública. **No hace falta migración.**
- Gemini: `@google/genai` 3.6 con `gemini-2.5-flash` (el modelo que ya usa la app) y la
  herramienta `googleSearch`.

## Flujo

1. **Precios → Tecnología → "Cargar producto nuevo"** abre `/precios/nuevo-producto`.
2. El usuario escribe el modelo (ej. "iPhone 18 Pro Max") y aprieta **"Buscar datos"**.
3. Servidor:
   - **Duplicados:** compara el modelo normalizado (etapa 2, `normalizeModel`) con los
     productos de tecnología de la web; si coincide, avisa con link al existente (se puede
     seguir igual).
   - **Paso 1 (búsqueda):** Gemini con `googleSearch` escribe un informe en texto con
     almacenamientos, colores (nombre en español si es habitual, si no el oficial), pantalla y
     RAM si corresponde, datos técnicos clave y destacados. Se guardan las fuentes
     (`groundingMetadata.groundingChunks` → título y URL).
   - **Paso 2 (estructura):** Gemini en modo JSON (`responseSchema`) convierte el informe en
     `{ name, family, storages[], colors[], screens[], ram[], description }`. La descripción
     sigue el estilo de las fichas actuales (se pasan 2 ejemplos reales recortados).
4. **Vista previa** (todo editable):
   - Nombre, categoría (por familia: "📱 iPhone Nuevos", "📱iPad", "💻 MacBook"), descripción y
     fuentes (links).
   - Opciones como chips editables: almacenamientos, colores, pantallas, RAM.
   - Tabla de precios: una fila por configuración sin color (almacenamiento × pantalla × RAM),
     precargada con el más bajo de las 3 tiendas (`matchOffers`/`lowestMatch` de la etapa 2) y
     el precio de cada tienda al costado. Vacío si nadie la tiene.
   - Fotos: zona para arrastrar varias. Gemini (visión) sugiere el color de cada foto entre los
     colores elegidos; el usuario lo corrige con un select. Se pueden reordenar; la primera de
     cada color es la imagen de su variante; la primera de todas es la principal.
5. Botones **"Guardar como borrador"** (`status: draft`) y **"Publicar"** (`status: publish`).
   Al terminar: link al producto en WordPress y a la pestaña Tecnología.

## Fotos (`src/lib/web-products/images.ts`)

- Con `sharp`: rotación EXIF, recorte del borde blanco/uniforme (`trim`), encuadre centrado en
  un lienzo **cuadrado blanco de 1200×1200** con margen del 6 %, salida **webp** calidad 85.
- Se suben a `product-images/web-products/<id de carga>/<n>.webp` y se pasa a WooCommerce la URL
  pública como `src`: WooCommerce la copia a su biblioteca de medios.
- Límites: hasta 12 fotos, 10 MB cada una, solo JPEG/PNG/WebP.

## Producto en WooCommerce (`src/lib/web-products/payload.ts`, puro)

- `POST products`: `type: variable`, `name`, `status`, `description` (HTML con `<p>` por
  párrafo), `categories: [{ id }]`, `images` (todas, en orden), `attributes`:
  Almacenamiento (id 1, variación), Color (id 4, variación), Condición (id 3, `["Nuevo"]`, no
  variación), y Display / RAM como atributos locales de variación si hay más de una opción o si
  la familia los usa.
- `POST products/{id}/variations/batch`: una variante por combinación (configuración × color),
  `regular_price` en USD (string), `stock_status: instock`, `image` = primera foto de su color
  (si tiene), atributos por id/nombre.
- Las configuraciones sin precio se crean igual, sin precio (WooCommerce no las vende).
- Sin etiqueta "pesos": se muestra en USD como el resto de la tecnología.
- Si falla la creación de variantes, se informa el error con link al producto creado (no se
  borra solo).

## Fuera de alcance

- Buscar, descargar o generar fotos; sacar fondos.
- Productos que no sean iPhone, iPad o MacBook nuevos.
- Editar productos existentes (eso es la pestaña Tecnología).
- Guardar borradores de carga en la app (la vista previa vive en la página; si se cierra, se
  vuelve a buscar).

## Verificación

- Tests: armado del payload (atributos, combinaciones, imágenes por color, configuraciones sin
  precio), parseo/validación de la respuesta estructurada, detección de duplicados, filas de
  precios sugeridos y procesamiento de imágenes (foto con fondo blanco y foto rectangular →
  1200×1200 webp).
- Prueba manual: cargar un modelo real como borrador, revisarlo en WordPress y después borrarlo
  o publicarlo.
