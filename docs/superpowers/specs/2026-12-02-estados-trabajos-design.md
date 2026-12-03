# Estados de los trabajos — diseño

## Objetivo

Seguir cada trabajo desde que el equipo entra hasta que se entrega, cobrando en
cualquier momento y en varias partes, y ver cuánto falta cobrar.

## Decisiones

- Estados: **En reparación** (`in_progress`), **Listo para retirar** (`ready`) y
  **Entregado** (`delivered`). No hay "Cancelado": un trabajo cargado por error se
  borra como hoy.
- Al crear un trabajo se elige el estado (arranca en "En reparación"; se puede
  elegir "Entregado" para un trabajo hecho en el momento).
- Cobros en cualquier momento y en varias veces ("Agregar cobro" en la ficha),
  sin importar el estado. Al crear el trabajo los cobros son opcionales.
- Precio acordado opcional (editable). Saldo = precio acordado − cobrado.
- El estado se puede cambiar a cualquiera de los otros (también para corregir).
  Pasar a "Entregado" con saldo pendiente muestra un aviso y se puede confirmar.

## Base de datos — migración `0010_estados_trabajos.sql`

- `jobs.status`: el check pasa a `('in_progress', 'ready', 'delivered')`, default
  `'in_progress'`. Antes se actualizan a `delivered` los que tuvieran otro valor
  (hoy todos son `delivered`).
- `jobs.agreed_price numeric` (null = sin precio acordado), check `>= 0`.
- `jobs.labor_is_manual boolean not null default false`.
- `fn_create_job`: lee `status`, `agreed_price` y `labor_is_manual` de `p_job`
  (status por defecto `in_progress`).
- `fn_add_job_payment(p_job_id, p_account_id, p_amount, p_exchange_rate, p_date)`:
  inserta el ingreso (categoría `trabajo`, descripción "Trabajo: …", `job_id`),
  suma el cobro en pesos a `total_charged` y, si `labor_is_manual` es false,
  recalcula `labor_price = total_charged − historical_materials_cost`.
  Todo en una sola transacción.

El total cobrado se sigue guardando en el trabajo porque los 145 trabajos
importados tienen total pero ningún cobro registrado.

## Lógica (sin base, con tests)

- `src/lib/jobs/job-status.ts`: `JOB_STATUSES`, `jobStatusLabel`, `isJobStatus`,
  y `pendingBalance(agreedPrice, totalCharged)` → `number | null` (null sin precio
  acordado; nunca negativo).
- `validateJobInput`: acepta `status`, `agreedPrice`, cobros opcionales; el payload
  incluye `status`, `agreed_price` y `labor_is_manual`.
- `validateAddPayment(input, accounts)`: cuenta existente, monto > 0, dólar > 0 si
  la cuenta es en USD; devuelve el monto en pesos.

## Pantallas

- **Nuevo trabajo**: selector de estado y campo "Precio acordado"; la sección de
  cobros puede quedar vacía.
- **Ficha**: estado con botones para cambiarlo; bloque Precio acordado / Cobrado /
  Falta cobrar; editar precio acordado; "Agregar cobro" (diálogo con cuenta,
  monto, dólar si es USD y fecha); aviso al entregar con saldo pendiente.
- **Lista**: etiqueta de color por estado; filtro Todos / En curso (en reparación +
  listo) / Entregados; resumen con cantidad en reparación, listos y total que falta
  cobrar de los trabajos en curso.

## Errores

Las server actions devuelven errores esperados como valor (mensaje en español) y
loguean los inesperados. Si la migración no está aplicada, las acciones fallan con
un mensaje genérico.

## Pruebas

Tests unitarios de `job-status.ts`, `validateJobInput` (estado, precio acordado,
sin cobros) y `validateAddPayment`. Verificación con vitest, tsc y eslint, y prueba
manual con el usuario tras aplicar la migración 0010.
