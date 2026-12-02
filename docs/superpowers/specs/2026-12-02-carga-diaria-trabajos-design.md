# Carga diaria de trabajos con descuento de stock — Diseño

Fecha: 2026-12-02. Completa la Fase 3 (el importador de Excel ya cargó el
histórico; esto es la carga del día a día).

## 1. Objetivo y alcance

Registrar un trabajo **una vez terminado y cobrado**, en un solo paso, como se
hacía en el Excel, pero con los repuestos de stock descontados automáticamente.

Incluye:
- Formulario `/trabajos/nuevo`.
- Detalle `/trabajos/[id]` con botón **Borrar** (devuelve el stock).
- Link a cada trabajo y botón "Nuevo trabajo" en el listado `/trabajos`.

Fuera de alcance (decisiones del usuario):
- **Estados del trabajo** (recibido → en proceso → entregado), seña, IMEI,
  teléfono, garantía: se agregan después; el esquema ya los soporta. Los
  trabajos nuevos se guardan con `status = 'delivered'`.
- **Editar** un trabajo guardado: para corregir se borra y se carga de nuevo.
- Movimientos de dinero (cuentas, cobro a una cuenta): Fase 4.

## 2. Formulario

| Campo | Comportamiento |
|---|---|
| Fecha | Por defecto hoy. Obligatoria. |
| Trabajo | Texto (qué se hizo). Obligatorio. |
| Cliente | Texto libre, opcional. |
| Ciudad | Texto con sugerencias de las ciudades ya cargadas (`listJobCities`), opcional. |
| Observaciones | Texto libre, opcional. |
| Dólar compra / venta | Precargados con `getTodayExchangeRate()`, editables. Se guardan en el trabajo. Si la cotización no se pudo obtener, quedan vacíos para cargarlos a mano. |
| Repuestos de stock | Líneas: artículo (buscador sobre artículos activos), cantidad (> 0) y costo unitario. El costo se precarga con el último costo del artículo (`last_cost_amount` + `last_cost_currency`) y es editable; si el artículo no tiene costo, arranca vacío y se avisa "sin costo cargado". Cada línea muestra el stock actual y, si la cantidad lo supera, el aviso "Stock insuficiente: quedaría en −N". **Ese aviso no impide guardar.** |
| Costos externos | Líneas: concepto (texto) + monto en ARS. Para tercerizados ("Tercerizado: cambio de placa (Juan)") y compras del día que no están en stock. No tocan el stock. |
| Total cobrado | Lo escribe el usuario (ARS). Obligatorio, ≥ 0. |
| Insumos | Calculado, solo lectura: Σ repuestos (cantidad × costo en ARS) + Σ costos externos. |
| Mano de obra | Calculada = total − insumos, **editable** a mano (casos especiales). Puede quedar negativa (trabajo a pérdida). |

**Conversión a pesos:** un costo en USD se pasa a ARS con el **dólar venta**
del trabajo. Si hay algún costo en USD y no hay dólar venta, no se puede
guardar ("Cargá el dólar venta para convertir los costos en USD").

Mientras el usuario no toque la mano de obra, se recalcula sola al cambiar el
total o los insumos; una vez editada a mano, queda fija, con un botón
"Recalcular" para volver al cálculo automático.

La rueda del mouse no cambia los campos numéricos (mismo `blurOnWheel` que la
revisión del importador).

## 3. Datos

Migración `0006_trabajos_carga_diaria.sql` (la aplica el usuario en el SQL
Editor):

```sql
alter table public.job_parts
  add column unit_cost numeric,
  add column unit_cost_currency text check (unit_cost_currency in ('ARS', 'USD'));

create table public.job_costs (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id) on delete cascade,
  description text not null,
  amount numeric not null,          -- ARS
  created_at timestamptz not null default now()
);
create index job_costs_job_idx on public.job_costs (job_id);
alter table public.job_costs enable row level security;
create policy "authenticated_full_access" on public.job_costs
  for all to authenticated using (true) with check (true);
```

Más las dos funciones de la sección 4.

Qué se guarda en un trabajo nuevo:
- `jobs`: `job_date`, `description`, `client_name`, `city`, `notes`,
  `dolar_compra_rate`, `dolar_venta_rate`, `total_charged`, `labor_price`,
  `currency = 'ARS'`, `status = 'delivered'`, y **`historical_materials_cost`
  = insumos calculados** (misma columna que llenó el importador, así el
  listado muestra Insumos igual para importados y nuevos).
- `job_parts`: una fila por repuesto con `quantity`, `unit_cost`,
  `unit_cost_currency` (copia del costo al momento de guardar: si el artículo
  se compra más caro después, el trabajo no cambia) y `unit_cost_usd`
  (el costo en USD, o el ARS dividido por el dólar venta; lo usa la vista
  `v_job_margins`; null si no hay dólar venta).
- `job_costs`: una fila por costo externo.
- `stock_movements`: por repuesto, `type = 'job_consumption'`,
  `quantity_delta = −cantidad`, `job_id`, `movement_date = job_date`,
  `note = 'Trabajo: <descripción>'`. El trigger existente descuenta
  `stock_actual`; el historial del artículo ya muestra "Consumo en trabajo".

## 4. Guardar y borrar: funciones atómicas en Postgres

Igual que `fn_confirm_invoice`: todo o nada, para que nunca quede un trabajo a
medias con el stock ya descontado.

- **`fn_create_job(p_job jsonb, p_parts jsonb, p_costs jsonb) returns uuid`**:
  inserta el job, sus `job_parts` + movimientos de consumo, y sus `job_costs`.
  Devuelve el id.
- **`fn_delete_job(p_job_id uuid) returns void`**: por cada `job_part`
  inserta un movimiento `type = 'return'`, `quantity_delta = +cantidad`,
  `note = 'Devolución por trabajo borrado: <descripción>'`, y después borra el
  job (`job_parts` y `job_costs` caen en cascada; los movimientos de consumo
  quedan con `job_id = null` por su FK `on delete set null`, y el historial
  del artículo cierra: −1 consumo, +1 devolución).

Ambas `security invoker` (RLS ya da acceso total a `authenticated`).

Los montos (insumos, mano de obra) los calcula la app y la función los guarda
tal cual; la función no recalcula.

## 5. Código

| Archivo | Responsabilidad |
|---|---|
| `src/lib/jobs/job-totals.ts` | Función pura: líneas de repuestos + costos externos + dólar venta + total (+ mano de obra manual opcional) → `{ insumos, manoDeObra, faltaDolar }`. Con tests. |
| `src/lib/jobs/job-input.ts` | Función pura: valida y normaliza lo que manda el formulario (descripción obligatoria, total ≥ 0, cantidades > 0, conceptos no vacíos, dólar venta si hay USD). Con tests. Se usa en el cliente y de nuevo en el servidor. |
| `src/lib/services/jobs.ts` | Suma `createJob` (llama a `fn_create_job`), `getJob` (con repuestos, nombres de artículo y costos), `deleteJob` (llama a `fn_delete_job`). |
| `src/app/(app)/trabajos/actions.ts` | Server actions: crear (valida con `job-input`, redirige al detalle) y borrar (revalida `/trabajos` y `/stock`). |
| `src/app/(app)/trabajos/nuevo/page.tsx` | Carga artículos activos, ciudades y cotización; renderiza el formulario. |
| `src/components/jobs/new-job-form.tsx` | Formulario cliente (líneas dinámicas, cálculo en vivo con `job-totals`). |
| `src/app/(app)/trabajos/[id]/page.tsx` | Detalle: datos, repuestos, costos externos, montos. |
| `src/components/jobs/delete-job-dialog.tsx` | Confirmación de borrado (mismo patrón que `DeleteArticleDialog`); avisa cuántos repuestos vuelven al stock. |
| `src/app/(app)/trabajos/page.tsx` | Botón "Nuevo trabajo"; cada fila linkea al detalle. |

## 6. Errores

- Validación en cliente (mensajes junto al campo) y de nuevo en la server
  action con la misma `job-input`, por si el cliente se saltea.
- Si `fn_create_job` falla, no se guarda nada; el formulario conserva lo
  cargado y muestra "No se pudo guardar el trabajo. Probá de nuevo."
- Si la cotización del día no se puede obtener, el formulario igual abre con
  los dólares vacíos.
- Stock insuficiente: solo aviso (decisión del usuario); el stock puede
  quedar negativo y se corrige con "Ajustar stock".

## 7. Pruebas

- Unitarias (vitest): `job-totals` (ARS, USD con dólar venta, sin dólar con
  costo USD, mano de obra manual, trabajo a pérdida) y `job-input`
  (obligatorios, cantidades, conceptos vacíos).
- Las funciones SQL no tienen tests automáticos (no hay base local): se
  verifican a mano después de aplicar la migración — crear un trabajo con un
  repuesto y ver el stock bajar; borrarlo y ver el stock volver.
