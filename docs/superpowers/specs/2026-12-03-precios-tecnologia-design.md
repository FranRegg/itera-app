# Precios de tecnología con competencia — Diseño

**Fecha:** 2026-12-03
**Etapa:** 2 de 3 del proyecto "carga y precios de la web" (1: accesorios automáticos —
terminada · 3: productos nuevos con IA).

## Problema

Los precios de iPhone, iPad y MacBook se definen a mano mirando a la competencia, entrando a
cada página. En la web hay precios sin tocar desde hace meses (ej. iPhone 17 Pro Max 512GB desde
mayo, iPad Air M4 desde abril).

## Objetivo

Una pantalla para ver, por cada configuración de tus productos de tecnología, tu precio, el de
3 competidores y hace cuánto no lo revisás, y subir varios precios nuevos a la web de una vez.
El precio lo sigue decidiendo el usuario.

## Lo que se verificó

- **Tu web**: tecnología = productos WooCommerce **variables**. Atributos: Almacenamiento,
  Color, Condición, y Display (iPad) o RAM (MacBook). Precio en **USD** por variante
  (`regular_price`), sin etiqueta "pesos". El precio casi siempre depende de la configuración y
  no del color (excepciones chicas, ej. Naranja USD 10 menos). Categorías: "📱 iPhone Nuevos",
  "📱iPad", "💻 MacBook".
- **Competencia** (sin login, `robots.txt` no lo prohíbe):
  - iPhone Rosario Norte: `https://iphonerosarionorte.com/api/stock` → JSON `{ items: [{ cat,
    fam, spec, color, cond, usd, ... }] }` (ej. `fam: "iPhone Duo"`, `spec: "256 GB"`,
    `cond: "nuevo"`).
  - iRosarioCentro: `https://irosariocentro.com/api/products` → JSON `{ products: [{ model,
    capacity, condition, priceUSD, category, color, ... }] }` (ej. `model: "18 Pro Max"`,
    `capacity: 512`, `condition: "Nuevo"`, `category: "iphone-nuevos"`).
  - Hutec: `https://hutec.com.ar/productos.js` → archivo JS de contenido con objetos que tienen
    `nombre`, `precio` (ARS) y `precioUsd`. **Se lee como texto** con expresiones regulares;
    nunca se ejecuta.

## Alcance

- Solo productos **nuevos** (condición "Nuevo"); los usados de la competencia se ignoran.
- Solo productos de tecnología de la web: productos variables de las categorías de iPhone, iPad
  y MacBook.
- Lectura de tu web y escritura de precios de variantes vía API de WooCommerce.

## Normalización y emparejamiento (`src/lib/tech-prices/`, funciones puras)

Clave de configuración = `familia · modelo · almacenamiento [· pantalla] [· ram]`, todo en
minúsculas y sin espacios extra:
- familia: `iphone`, `ipad`, `macbook` (detectada por nombre o categoría).
- modelo: el resto del nombre sin la familia ni palabras de relleno ("apple", "nuevo",
  "sellado"), con `"` y espacios normalizados (ej. `17 pro max`, `air m4`, `air m5 13`).
- almacenamiento en GB (`1TB` → `1024`, `"256 GB"` → `256`).
- pantalla (iPad: `11`/`13`) y RAM (MacBook) solo si el producto los tiene.

Ej.: "iphone 17 Pro Max" + 256GB, "17 Pro Max" + 256 e "iPhone 17 Pro Max 256GB" →
`iphone · 17 pro max · 256`.

Si una tienda no tiene la clave: "—". Cada precio de competencia guarda el nombre original para
mostrarlo al pasar el mouse. Si una tienda tiene varias ofertas para la misma clave (colores),
se toma la más barata.

## Lectura de la competencia

- Un lector por tienda: `fetch` → parser puro que devuelve `{ key, name, priceUsd }[]`.
- Se leen todas juntas **una vez por día** al abrir la pestaña (si la última lectura exitosa de
  alguna no es de hoy en Argentina) y con el botón **"Actualizar competencia"**.
- Si una tienda falla, se conservan sus últimos datos con su fecha y se avisa
  "No se pudo leer Hutec hoy (último dato: 02/12)". Nunca se pisan datos buenos con vacío.

## Datos (migración `0015`)

```sql
create table public.competitor_prices (
  store text not null,            -- 'rosario_norte' | 'irosariocentro' | 'hutec'
  key text not null,              -- clave de configuración normalizada
  name text not null,             -- nombre original en la tienda
  price_usd numeric not null,
  read_at timestamptz not null,
  primary key (store, key)
);
create table public.competitor_reads (
  store text primary key,
  last_ok_at timestamptz,
  last_error text,
  last_error_at timestamptz
);
```

Al leer bien una tienda: se reemplazan todas sus filas (borrar + insertar) y se guarda
`last_ok_at`. RLS `authenticated` acceso total, como el resto.

Tus precios y fechas **no** se guardan: se leen en vivo de WooCommerce
(`products?category=…&type=variable` + `products/{id}/variations`).

## Pantalla: Precios → pestaña "Tecnología"

- Aviso arriba: "N precios sin revisar hace más de 7 días" y dólar de hoy (blue + ajuste) de
  referencia.
- Estado de cada tienda: fecha de última lectura o error. Botón "Actualizar competencia".
- Tabla agrupada por producto y configuración sin color:
  producto · configuración · tu precio USD · Rosario Norte · iRosarioCentro · Hutec · más bajo ·
  días sin revisar · precio nuevo.
  - "Días sin revisar" = días desde el `date_modified` más reciente de las variantes del grupo;
    más de 7 → fila marcada.
  - Si las variantes del grupo tienen precios distintos: "varía por color" y se despliega una
    sub-fila por color con su propio campo.
- Botón **"Subir cambios a la web"**: junta los campos cargados y usa
  `products/{id}/variations/batch` (un request por producto). El precio de una fila se aplica a
  todas sus variantes; el de una sub-fila, solo a esa. Muestra cuántos se subieron y los errores.

## Fuera de alcance

- Corrección manual del emparejamiento (se evalúa si hace falta).
- Usados, Samsung, consolas.
- Sugerencia automática de precio o cambios sin intervención.
- Historial de precios de la competencia.

## Verificación

- Tests de los 3 parsers con muestras reales recortadas (`src/lib/tech-prices/__fixtures__/`).
- Tests de normalización (familias, almacenamiento, pantalla, RAM, nombres de las 3 tiendas y
  de tu web), agrupamiento por configuración y días sin revisar.
- Prueba manual: abrir la pestaña, controlar 3–4 filas contra las páginas de la competencia,
  cambiar un precio y verlo en la web.

## Corrección (2026-12-03)

`hutec.com.ar/productos.js` NO es el catálogo vivo: es una copia de respaldo (el archivo tiene
`planilla: ""` porque el catálogo sale de su sistema interno). Puede tener precios viejos (ej.
iPhone 18 Pro 256GB: US$ 1.610 en el archivo, US$ 1.400 en su página). Su sistema interno NO se
lee (decisión del usuario). Decisión: Hutec sigue en la comparación, marcado con un aviso de que
puede estar desactualizado.
