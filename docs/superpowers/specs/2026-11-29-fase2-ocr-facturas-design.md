# Fase 2 — OCR de facturas con IA (Gemini)

**Fecha:** 2026-11-29
**Estado:** Aprobado
**Depende de:** Fase 1 (esquema base: `invoices`, `invoice_items`, `stock_movements`,
`fn_confirm_invoice` — ya creados).

## 1. Contexto

Hoy cargar una compra de stock implica tipear cada ítem a mano
(`registerPurchase`, Fase 1). Esta fase agrega: sacarle una foto (o subir un
PDF/imagen) a la factura/remito del proveedor, que Gemini la lea y proponga
los ítems, y una pantalla de revisión donde se corrige/vincula todo antes de
impactar el stock. Nunca se escribe en `stock_movements` hasta que el dueño
confirma explícitamente.

## 2. Arquitectura

```
src/app/(app)/facturas/
├── page.tsx              listado de facturas (draft / confirmed)
├── nueva/page.tsx         subir foto/PDF + dispara la extracción
└── [id]/page.tsx          pantalla de revisión y confirmación

src/lib/ai/gemini/
├── client.ts              cliente @google/genai (GEMINI_API_KEY)
└── extract-invoice.ts     prompt + parseo de la respuesta a InvoiceExtraction

src/lib/services/invoices.ts   CRUD de invoices/invoice_items + confirmación
```

**Storage:** nuevo bucket **`invoices`**, privado — a diferencia de
`product-images` (Fase 5, público), las fotos de facturas solo las puede
leer un usuario autenticado del proyecto.

## 3. Esquema

`invoices` e `invoice_items` ya existen desde la migración de Fase 1; no se
modifican. Única adición:

```sql
insert into storage.buckets (id, name, public)
values ('invoices', 'invoices', false)
on conflict (id) do nothing;

create policy "authenticated_upload_invoices"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'invoices');

create policy "authenticated_read_invoices"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'invoices');
```

## 4. Flujo

1. **Subir** (`/facturas/nueva`): `<input type="file" accept="image/*,application/pdf" capture="environment">`
   — en celular abre la cámara directo; en desktop, el selector de archivos
   normal. El archivo se sube a Storage (`invoices/{invoice_id}/original.*`)
   y se crea la fila `invoices` (`status: 'draft'`) con `storage_path`.
2. **Extracción (Gemini):** se manda el archivo (Gemini soporta imagen y PDF
   nativamente, sin preprocesamiento) con un prompt que pide JSON
   estructurado: `invoice_date`, `currency` (ARS/USD), y por ítem:
   `description`, `quantity`, `unit_price`. La respuesta cruda se guarda en
   `invoices.ocr_raw` (para poder depurar extracciones malas) y se insertan
   las filas `invoice_items` (`match_status: 'new'` por defecto).
3. **Matching automático:** por cada ítem, se busca el artículo activo más
   parecido por nombre (`ilike` sobre palabras del nombre detectado). Si hay
   un candidato razonable, se guarda `article_id` y `match_status: 'linked'`;
   si no, queda `'new'` con la descripción detectada por la IA, lista para
   convertirse en artículo nuevo al confirmar.
4. **Revisión (`/facturas/[id]`):** tabla editable, una fila por ítem:
   - Descripción (editable)
   - Cantidad y precio unitario (editables)
   - Acción: **Vincular a artículo existente** (selector, preseleccionado si
     hubo match automático) / **Crear artículo nuevo** (preseleccionado por
     defecto cuando no hubo match, con el nombre detectado precargado) /
     **Ignorar este ítem**
   - A nivel factura: fecha, moneda y cotización (editables), proveedor
     (campo de texto libre y opcional — sin autodetección ni vínculo a la
     tabla `suppliers` en esta fase)
5. **Confirmar:** Server Action que, dentro de una transacción:
   - Por cada ítem `'new'` no ignorado: crea el artículo (`createArticle`,
     reusando el servicio de Fase 1) y actualiza el ítem con el
     `article_id` nuevo.
   - Llama a `fn_confirm_invoice(invoice_id)` (función SQL ya creada en
     Fase 1) para generar los `stock_movements` de compra de todos los
     ítems `'linked'` y marcar la factura `confirmed`.
   - Esto reutiliza la pieza atómica que ya existe en la base — no se
     duplica lógica de impacto en stock.

## 5. Manejo de errores

- Si Gemini falla o devuelve algo no parseable: la factura queda en
  `draft` sin ítems, con el mensaje de error visible en la página y un
  botón **"Reintentar extracción"** que vuelve a mandar el mismo archivo
  (ya subido a Storage, no hace falta resubirlo).
- Mientras la factura esté en `draft`, es editable libremente; una vez
  `confirmed`, la página pasa a modo solo-lectura (no se puede re-confirmar
  ni reabrir — un error post-confirmación se corrige con un ajuste manual
  de stock, como cualquier otro error de carga).

## 6. IA — modelo y prompt

- Modelo: `gemini-2.5-flash` (multimodal, rápido y barato — suficiente para
  extracción estructurada; no hace falta `pro` para este caso de uso).
- Se usa `responseSchema` del SDK (`@google/genai`) para forzar JSON
  estructurado en vez of parsear texto libre, minimizando parseo frágil.
- El prompt incluye contexto del rubro (venta y reparación de iPhones/PCs)
  para mejorar el reconocimiento de nombres típicos (baterías
  autoprogramables, pantallas, etc.), pero no incluye el catálogo completo
  de artículos — el matching por nombre se hace después, en SQL, no dentro
  del prompt.

## 7. UI — listado de facturas

`/facturas` lista todas las facturas con su estado (`Borrador` / `Confirmada`),
fecha y proveedor, con link a cada una. Las `Borrador` muestran un badge para
que no se olviden de confirmarlas o descartarlas.

## 8. Variables de entorno

```
GEMINI_API_KEY=
```
(ya documentada en `.env.example` desde el diseño original del proyecto;
esta fase es la primera en usarla).

## 9. Fuera de alcance

- Vínculo del proveedor detectado a la tabla `suppliers` (queda como texto
  libre opcional; se puede agregar en una fase posterior si hace falta
  reportar por proveedor).
- Edición de facturas ya confirmadas.
- Subida de múltiples facturas en lote.
