# Editar trabajos — diseño

## Objetivo

Corregir un trabajo ya cargado sin borrarlo: datos, repuestos (el stock se ajusta
solo), costos externos y mano de obra. Los cobros se corrigen desde la ficha
(agregar ya existe; ahora también borrar).

## Decisiones

- Pantalla `/trabajos/[id]/editar` con el mismo formulario de "Nuevo trabajo",
  precargado. Sin sección de cobros (se manejan en la ficha); el total cobrado se
  muestra fijo. Estado y precio acordado siguen editándose en la ficha.
- Trabajos sin repuestos ni costos pero con insumos (los importados del Excel): el
  formulario precarga un costo externo "Insumos (importado del Excel)" con ese
  monto, para que los insumos no queden en $0.
- Mano de obra: arranca como manual si `labor_is_manual` o si no coincide con
  cobrado − insumos (redondeado a centavos); si no, se recalcula.
- Aviso de stock: el disponible de cada artículo suma lo que el trabajo ya tenía
  descontado.
- Borrar un cobro desde la ficha, con confirmación.

## Base de datos — migración `0011_editar_trabajos.sql`

- `fn_update_job(p_job_id, p_job, p_parts, p_costs)`: actualiza fecha,
  descripción, cliente, ciudad, observaciones, dólares, `historical_materials_cost`,
  `labor_price` y `labor_is_manual` (no toca total cobrado, estado ni precio
  acordado); borra los movimientos `job_consumption` del trabajo, sus `job_parts` y
  `job_costs`, y los vuelve a insertar como `fn_create_job`. Los triggers de stock
  corrigen el stock con la diferencia. Si `labor_is_manual` es false, la mano de obra
  es `total_charged − insumos` calculada en la base (con el total guardado).
- `fn_delete_job_payment(p_transaction_id)`: borra el ingreso (el trigger devuelve
  el saldo a la cuenta), resta su monto en pesos de `total_charged` y recalcula la
  mano de obra si no es manual. Solo para transacciones con `job_id`.

## Lógica (sin base, con tests)

- `src/lib/jobs/job-edit.ts`:
  - `jobToFormInput(job)` → valores iniciales del formulario (datos, repuestos,
    costos con el caso importado, `manualLabor`).
  - `stockForEdit(articles, jobParts)` → stock disponible sumando lo ya descontado.
- `validateJobInput` acepta `{ fixedTotal }` para el modo edición: el total cobrado
  sale de ese valor y no se validan cobros.

## Pantallas

- **Ficha**: botón "Editar"; botón "Borrar" por cobro con confirmación.
- **Editar**: formulario precargado; al guardar vuelve a la ficha.

## Errores

Server actions devuelven errores esperados como valor y loguean los inesperados.

## Pruebas

Tests de `job-edit.ts` y de `validateJobInput` con `fixedTotal`. vitest, tsc,
eslint y prueba manual tras aplicar la migración 0011.
