# Finanzas (cuentas, movimientos y cobros de trabajos) — Diseño

Fecha: 2026-12-02. Primera mitad de la Fase 4. Las recomendaciones de compra
con IA van en un diseño aparte, después.

## 1. Objetivo y alcance

Reemplazar el recuento de dinero que hoy se anota en un grupo de WhatsApp:
saber cuánta plata hay en cada lugar y registrar todo lo que entra y sale.

Incluye:
- Pantalla `/finanzas`: saldos por cuenta, acciones (ingreso/egreso,
  transferencia, compra/venta de dólares, ajuste de saldo) y lista de
  movimientos con filtros.
- Cobros dentro del formulario de trabajo (`/trabajos/nuevo`): el total
  cobrado pasa a ser la suma de los cobros, y cada cobro entra como ingreso
  en su cuenta.

Fuera de alcance (decisiones del usuario):
- Total combinado / patrimonio en una sola moneda: no se muestra.
- Descontar de una cuenta al registrar una compra de stock, al confirmar una
  factura o al cargar costos externos de un trabajo: por ahora se cargan a
  mano como egresos.
- Editar movimientos: se borran y se cargan de nuevo.
- Crear o renombrar cuentas desde la app: las tres cuentas las crea la
  migración.

## 2. Cuentas

| Cuenta | `kind` | Moneda |
|---|---|---|
| Efectivo pesos | `efectivo` | ARS |
| Personal Pay | `billetera` | ARS |
| Dólares billete | `usd_billete` | USD |

La migración las crea con saldo 0 (solo si no existe ya una cuenta con ese
nombre). Los saldos reales se cargan con "Ajustar saldo".

`accounts.balance` lo mantiene el trigger existente `trg_transactions_apply`
a partir de `transactions`; nunca se edita directo.

## 3. Categorías

Lista fija en código (`src/lib/finance/categories.ts`), guardada como texto
en `transactions.category`:

| Código | Etiqueta | Tipo |
|---|---|---|
| `trabajo` | Trabajo | ingreso (solo la usan los cobros de trabajos) |
| `venta` | Venta de equipos / accesorios | ingreso |
| `aporte` | Aporte de socios | ingreso |
| `otro_ingreso` | Otro ingreso | ingreso |
| `compra_stock` | Compra de stock | egreso |
| `tercerizados` | Tercerizados | egreso |
| `retiro` | Retiro de socios | egreso |
| `gastos_fijos` | Gastos fijos (alquiler, servicios, internet) | egreso |
| `publicidad` | Publicidad | egreso |
| `otro_gasto` | Otro gasto | egreso |
| `ajuste` | Ajuste de saldo | los dos (lo usa solo "Ajustar saldo") |

Las transferencias y las compras/ventas de dólares no llevan categoría
(`category = null`, con `transfer_group_id`).

## 4. Pantalla `/finanzas`

**Saldos:** una tarjeta por cuenta (Efectivo pesos, Personal Pay, Dólares
billete) con su saldo en su moneda. Sin total combinado.

**Acciones** (cada una en un diálogo):

1. **Ingreso / Egreso:** cuenta, ingreso o egreso, monto (en la moneda de la
   cuenta), categoría (solo las del tipo elegido, sin `trabajo` ni
   `ajuste`), fecha (hoy por defecto), descripción opcional. Una fila en
   `transactions`, `exchange_rate = 1`.
2. **Transferencia:** cuenta origen, cuenta destino (distinta, misma
   moneda), monto, fecha, descripción opcional. Dos filas (`out` en origen,
   `in` en destino) con el mismo `transfer_group_id`.
3. **Comprar / vender dólares:** cuenta en pesos, cuenta en dólares, sentido
   (comprar = salen pesos y entran dólares; vender = al revés), monto en USD,
   cotización (precargada con el dólar del día: venta para comprar, compra
   para vender; editable), monto en pesos (= USD × cotización, editable: si
   se edita, la cotización pasa a ser pesos ÷ USD). Dos filas con el mismo
   `transfer_group_id`; las dos guardan `exchange_rate` = cotización.
4. **Ajustar saldo (conteo):** cuenta, saldo real contado, fecha. Si difiere
   del saldo del sistema, una fila por la diferencia (`in` si sobra, `out` si
   falta), categoría `ajuste`, descripción "Ajuste por conteo". Si coincide,
   no se crea nada y se avisa "El saldo ya coincide".

**Movimientos:** lista del más nuevo al más viejo (por `tx_date` y
`created_at`), filtrable por cuenta, categoría y mes (por defecto el mes
actual). Columnas: fecha, cuenta, descripción/categoría, monto con signo y
moneda. Debajo del filtro, totales del período por moneda: ingresos y
egresos, sin contar transferencias ni compras/ventas de dólares (no cambian
cuánta plata hay). Un cobro de trabajo linkea a `/trabajos/[id]`.

**Borrar:** botón en cada movimiento manual, con confirmación. En una
transferencia o compra/venta de dólares borra las dos filas del grupo. Los
movimientos con `job_id` no muestran el botón (se borran borrando el
trabajo), y la server action también lo rechaza.

## 5. Cobros en el formulario de trabajo

- "Total cobrado" deja de ser un campo: se reemplaza por la sección
  **Cobros**, que arranca con una línea vacía. Cada línea: cuenta, monto (en
  la moneda de la cuenta) y, si la cuenta es en USD, cotización (precargada
  con el dólar compra del trabajo, editable). "+ Agregar cobro" y "Quitar".
- **Total cobrado = Σ cobros en pesos** (ARS tal cual; USD × su cotización).
  Mano de obra = total − insumos (como hoy, editable a mano).
- Sin cobros (o con la única línea vacía y quitada) el trabajo se guarda con
  total $0 (trabajos a pérdida o sin cargo).
- Validación: cuenta elegida, monto > 0, y cotización > 0 en los cobros en
  USD.
- Al guardar, cada cobro es una fila en `transactions`: `direction = 'in'`,
  `amount` y `currency` del cobro, `exchange_rate` (1 en ARS),
  `category = 'trabajo'`, `description = 'Trabajo: <descripción>'`,
  `job_id`, `tx_date = job_date`. En la misma función atómica que crea el
  trabajo.
- Al borrar el trabajo se borran sus cobros (antes de borrar el job, porque
  la FK de `transactions.job_id` es `on delete set null`).
- El detalle del trabajo muestra una tabla de cobros (cuenta, monto,
  cotización).
- Los trabajos importados del Excel no tienen cobros y no tocan los saldos.

## 6. Datos

Migración `0007_finanzas.sql` (la aplica el usuario en el SQL Editor):

- Inserta las tres cuentas (si no existen por nombre).
- Reemplaza `fn_create_job(p_job, p_parts, p_costs)` por
  `fn_create_job(p_job, p_parts, p_costs, p_payments)`: igual que hoy, más un
  insert en `transactions` por cada cobro. (Se hace `drop function` de la
  firma vieja y se crea la nueva.)
- Reemplaza `fn_delete_job`: además borra las `transactions` del trabajo
  antes de borrarlo.

Transferencias y compras/ventas de dólares se insertan como un único
`insert` de dos filas (un solo statement, atómico); borrar un grupo es un
único `delete ... where transfer_group_id = ...`. No hacen falta funciones
nuevas.

## 7. Código

| Archivo | Responsabilidad |
|---|---|
| `src/lib/finance/categories.ts` | Lista de categorías (código, etiqueta, tipo) |
| `src/lib/finance/movements.ts` (+ test) | Funciones puras: armar las filas de un ingreso/egreso, transferencia, compra/venta de dólares y ajuste, validando moneda/cuentas; diferencia del ajuste; totales del período |
| `src/lib/jobs/job-payments.ts` (+ test) | Total en pesos de los cobros y validación de cada cobro |
| `src/lib/jobs/job-input.ts` | `total` sale de los cobros; el payload suma `payments`; recibe las cuentas para conocer su moneda |
| `src/lib/services/finance.ts` | `listAccounts`, `listTransactions(filtros)`, `insertTransactions(filas)`, `deleteTransaction(id)` |
| `src/lib/services/jobs.ts` | `createJob` manda `p_payments`; `getJob` trae los cobros |
| `src/app/(app)/finanzas/page.tsx` | Saldos, botones, filtros y lista |
| `src/app/(app)/finanzas/actions.ts` | Server actions de cada acción y de borrar |
| `src/components/finanzas/*` | Diálogos (movimiento, transferencia, dólares, ajuste) y botón de borrar |
| `src/components/jobs/new-job-form.tsx` | Sección Cobros en lugar de "Total cobrado" |
| `src/app/(app)/trabajos/[id]/page.tsx` | Tabla de cobros |

## 8. Errores

- Validación en el cliente y de nuevo en la server action con las mismas
  funciones puras.
- Fallo al guardar: no se guarda nada (insert único o función atómica) y se
  muestra "No se pudo guardar. Probá de nuevo."
- Si la cotización del día no se puede obtener, los campos de cotización
  quedan vacíos para cargarlos a mano.

## 9. Pruebas

- Unitarias (vitest): `movements` (filas de cada acción, rechazo de
  transferencia entre monedas distintas o misma cuenta, compra/venta con
  montos y cotización, diferencia del ajuste en los dos sentidos y cero,
  totales del período sin transferencias) y `job-payments` (total en pesos
  con ARS y USD, validaciones). Ajustar los tests de `job-input`.
- Manual en la app con el usuario: cargar saldos iniciales con "Ajustar
  saldo", un egreso, una transferencia, una compra de dólares, un trabajo con
  dos cobros (ver subir los saldos) y borrarlo (ver volver los saldos).
