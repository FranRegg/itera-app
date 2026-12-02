# Fase 3 — Importador de `ITera.xlsx` (Stock + Trabajos)

**Fecha:** 2026-11-30
**Estado:** Aprobado
**Depende de:** Fase 1 (esquema de `articles`/`stock_movements`/`jobs`), Fase 2
(`findBestArticleMatch`, reusado tal cual), cliente de Gemini (`src/lib/ai/gemini/client.ts`).

## 1. Contexto

El stock y el historial de trabajos reales del negocio viven hoy en
`C:\Users\Usuario\Desktop\ITera.xlsx` (solapas `Stock` y `Trabajos`), cargados
a mano en Excel durante meses. Esta fase migra ese archivo a la webapp **una
sola vez** (migración inicial, no un sincronizador recurrente — confirmado en
el brainstorming) para que de ahí en más todo se cargue en el sistema.

Los datos reales tienen formatos mezclados y texto libre (visto al inspeccionar
el archivo):

- **Stock**: `Precio compra` mezcla pesos (`$31,226.00`), dólares con
  equivalente (`60usd ($84.000)`), dólares solos (`585usd`) y algún rango
  (`40-45usd` en `Precio de venta`). Varias filas tienen en `Observaciones`
  algo como "Se vendio el 26/04/26" — el artículo ya no está en stock real
  aunque la fila diga cantidad 1.
- **Trabajos**: 149 filas con `Fecha`, `Trabajo` (descripción con el nombre
  del cliente mezclado adentro, ej. "...a Gustavo Brambilla"),
  `Observaciones`, `Ciudad`, `Dolar compra`, `Dolar venta`, `Insumos`,
  `Mano de Obra`, `Total` (= Insumos + Mano de Obra).

## 2. Arquitectura

```
src/app/(app)/importar-excel/
├── page.tsx           subir ITera.xlsx (un solo archivo, ambas solapas)
├── stock/page.tsx     revisión y confirmación de la solapa Stock
└── trabajos/page.tsx  revisión y confirmación de la solapa Trabajos

src/lib/import/
├── parse-price.ts            función pura: texto crudo → {amount, currency} | null
├── parse-stock-sheet.ts      fila cruda de Excel → fila de Stock normalizada
├── parse-trabajos-sheet.ts   fila cruda de Excel → fila de Trabajo normalizada
├── extract-client-names.ts   1 llamada a Gemini con las 149 descripciones → nombres sugeridos
└── commit-import.ts          Server Actions: confirmar Stock / confirmar Trabajos
```

El `.xlsx` **no se guarda en Storage** — se parsea en memoria con `xlsx`
(ya instalado) al subirlo y se descarta. A diferencia de Facturas (Fase 2),
acá no hace falta reintentar sobre el mismo archivo más adelante: si algo
sale mal, se vuelve a subir.

## 3. Esquema — columnas nuevas en `jobs`

```sql
alter table public.jobs
  add column city text,
  add column notes text,
  add column dolar_compra_rate numeric,
  add column dolar_venta_rate numeric,
  add column historical_materials_cost numeric;
```

Nombres en inglés, consistentes con el resto del esquema (decisión explícita
del brainstorming: la webapp que el usuario ve está en castellano, los
nombres de columna en la base son plomería interna invisible).

- `city`: la "Ciudad" del Excel.
- `notes`: la "Observaciones" del Excel (separado de `description`, que
  guarda el texto de "Trabajo").
- `dolar_compra_rate` / `dolar_venta_rate`: las dos cotizaciones del Excel
  (no se conflan en el `exchange_rate` genérico que ya existe, para no
  perder precisión en el cálculo de rentabilidad real).
- `historical_materials_cost`: el monto de "Insumos". No se vincula a
  `job_parts` (artículos reales) porque el Excel no dice qué repuesto
  específico se usó en cada trabajo — es una cifra histórica suelta.

## 4. `parse-price.ts` (función pura, TDD)

```ts
export type ParsedPrice = { amount: number; currency: "ARS" | "USD" } | null;
export function parsePrice(raw: string): ParsedPrice;
```

Casos reales a cubrir (del archivo real):

| Entrada | Salida |
|---|---|
| `" $31,226.00"` | `{ amount: 31226, currency: "ARS" }` |
| `"60usd ($84.000)"` | `{ amount: 60, currency: "USD" }` (se prioriza el monto en USD explícito; el equivalente en pesos entre paréntesis se ignora) |
| `"585usd"` | `{ amount: 585, currency: "USD" }` |
| `"400usd(596000)"` | `{ amount: 400, currency: "USD" }` |
| `"40-45usd"` (rango) | `null` — se deja vacío para cargar a mano en la revisión |
| `""` / solo espacios | `null` |

## 5. Flujo Stock

1. **Parseo**: cada fila de la solapa Stock pasa por `parse-stock-sheet.ts`,
   que usa `parse-price.ts` sobre "Precio compra" y "Precio de venta", y
   detecta si "Observaciones" sugiere que ya se vendió (heurística simple:
   contiene "vendi" case-insensitive) para **preseleccionar** el checkbox de
   revisión — el usuario lo confirma o corrige, no se decide solo.
2. **Matching contra artículos ya creados en esta corrida**: por cada fila,
   se agrupan por nombre idéntico (`articleKey`: sin mayúsculas, acentos ni espacios de más; un parecido difuso mezclaba modelos distintos) contra
   los artículos que esta misma importación ya creó — así "Cargador 20W
   Apple", comprado en 3 fechas distintas, se consolida en **un solo
   artículo con 3 `stock_movements` de compra**, no 3 artículos duplicados.
   No se matchea contra artículos preexistentes fuera de la importación
   (asumimos que antes de este import el catálogo real está vacío o es
   irrelevante para este merge).
3. **Pantalla de revisión** (misma filosofía que la de Facturas, Fase 2):
   tabla editable, una fila por línea del Excel — detalle (nombre), cantidad,
   precio/moneda de compra, precio/moneda de venta, y checkbox **"Ya
   vendido"**.
4. **Confirmar** (Server Action, todo en una transacción lógica):
   - Por cada fila **no marcada** "ya vendido": crea o reusa el artículo
     (por el matching del paso 2) e inserta un `stock_movement` tipo
     `purchase` con los datos de precio/fecha/cantidad.
   - Por cada fila **marcada** "ya vendido": igual que arriba, pero además
     inserta un segundo movimiento tipo `sale` con `quantity_delta` negativo
     igual a la cantidad comprada — así el historial de precio de compra
     queda completo pero `stock_actual` no se infla con algo que ya no está.
   - `sale_price` del artículo se completa con "Precio de venta" si se pudo
     parsear (si quedó vacío por ser un rango, el artículo queda sin precio
     de venta cargado — se completa a mano después, como cualquier artículo).

## 6. Flujo Trabajos

1. **Extracción de cliente con IA**: antes de mostrar la revisión, se manda
   **una sola llamada** a Gemini con las 149 descripciones completas (todas
   juntas, no una por fila), pidiendo un JSON `{ index, client_name | null }[]`
   — mucho más barato y rápido que 149 llamadas sueltas.
2. **Pantalla de revisión**: tabla editable — fecha, trabajo (descripción),
   observaciones, ciudad, cliente sugerido (editable), insumos, mano de
   obra, total, dólar compra, dólar venta.
3. **Confirmar**: un `job` por fila con:
   - `job_date` = Fecha, `description` = Trabajo, `notes` = Observaciones,
     `city` = Ciudad, `client_name` = sugerido/editado,
     `labor_price` = Mano de Obra, `historical_materials_cost` = Insumos,
     `total_charged` = Total, `currency` = "ARS",
     `dolar_compra_rate` / `dolar_venta_rate` = las dos cotizaciones,
     `status` = "delivered" (son trabajos históricos ya terminados y
     cobrados).
   - `import_hash` = hash de `fecha + trabajo + total`, con constraint
     `unique` ya existente en el esquema — si el importador se corre dos
     veces por error, el segundo intento no duplica (la fila con hash
     repetido se omite silenciosamente, se informa el conteo de omitidas).
   - No se crean `job_parts` (no hay artículo específico que vincular desde
     el dato histórico de "Insumos").

## 7. Testing

- `parse-price.ts`: función pura, TDD completo con los 6 casos de la
  tabla del punto 4 (y alguno extra: números con espacios, mayúsculas
  "USD").
- `findBestArticleMatch`: ya tiene tests desde Fase 2, no se vuelve a
  testear — se reusa el archivo tal cual, sin modificarlo.
- El resto (parseo de filas, llamada a Gemini, Server Actions de
  confirmación) sigue el patrón sin test unitario ya establecido en Fases 1,
  2 y 5 para la capa de integración con DB/IA — se verifica con una prueba
  manual final contra el Excel real.

## 8. Fuera de alcance

- Sincronización recurrente del Excel (es una migración de una sola vez).
- Vincular "Insumos" de Trabajos a artículos reales de stock.
- Módulo de carga diaria de trabajos nuevos (UI de `/trabajos` para cargar
  servicios día a día) — queda para una fase posterior; esta fase solo
  importa el histórico.
- Matching de Stock contra artículos que ya existieran en el catálogo antes
  de este import.
