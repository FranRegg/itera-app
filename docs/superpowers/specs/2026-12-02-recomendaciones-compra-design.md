# Recomendaciones de compra con IA — Diseño

**Fecha:** 2026-12-02
**Fase:** 4, segunda mitad (parte 1 de 2)
**Rama:** `recomendaciones-compra`

## Objetivo

Que la pantalla **Recomendaciones** diga qué repuestos comprar, cuántos y en qué
orden, según lo que se viene usando, el stock que queda y la plata disponible; y que
avise qué artículos subieron de precio en las propias compras.

## Fuera de alcance

- **Precios de páginas de proveedores (UnionTools, etc.)**: es la parte 2, un proyecto
  aparte. La pantalla queda preparada para sumarle esos datos después.
- **Proveedor más conveniente**: las compras importadas del Excel no tienen proveedor
  (solo la única factura cargada por OCR). Se podrá sumar cuando haya más facturas.
- Stock mínimo por artículo, publicar la app, tareas programadas en un servidor.

## Datos disponibles hoy

- 82 artículos activos, ninguno con stock mínimo.
- 82 compras (`stock_movements` tipo `purchase`, sep 2025 – nov 2026) con precio,
  moneda y fecha.
- 145 trabajos (ene 2025 – dic 2026), ninguno con repuestos asociados: el consumo
  real registrado es casi nulo. **Por eso la demanda se deduce** de las descripciones
  de los trabajos y de las compras repetidas; el consumo real (`job_consumption`) pesa
  cada vez más a medida que se cargan trabajos con repuestos.

## Pantalla

`/recomendaciones` muestra la última recomendación guardada:

1. **Encabezado**: fecha de generación, botón **Generar de nuevo**, presupuesto usado.
2. **Resumen**: 3 a 5 líneas escritas por la IA.
3. **Lista de compras** ordenada por prioridad (urgente / conviene / puede esperar).
   Por fila: artículo, stock actual, unidades a comprar, costo estimado (moneda de
   compra y equivalente en pesos) y motivo en una línea. Una línea divisoria marca
   **hasta dónde alcanza el presupuesto**.
4. **Repuestos que no hay en stock pero se usan**: deducidos de los trabajos, con la
   cantidad de trabajos que los mencionan y el motivo.
5. **Alertas de precio**: artículos cuyo último precio de compra subió frente al
   anterior, con el porcentaje (calculado por el sistema).
6. **Anteriores**: desplegable con las recomendaciones de semanas pasadas.

Sin recomendación o con la última de más de 7 días, al abrir la página se genera sola
("Generando recomendación…"). Si falla: "No se pudo generar la recomendación. Probá de
nuevo." y se sigue mostrando la anterior.

## Cómo se genera

1. **Datos (código propio, con tests)**:
   - Por artículo activo: stock actual; compras de los últimos 12 meses (veces y
     unidades); último precio y el anterior con su moneda; consumo real a 90 días y
     12 meses.
   - **Alertas de precio**: último precio contra el anterior. Misma moneda → se
     comparan directo; monedas distintas → se comparan en USD (`unit_price_usd`).
     Solo subas.
   - **Presupuesto**: saldo de *Efectivo pesos* + *Personal Pay* (las cuentas en
     pesos). Los dólares quedan afuera.
   - **Trabajos del último año**: fecha y descripción.
   - **Cotización**: dólar venta del día (`getTodayExchangeRate`).
2. **Gemini** (`gemini-2.5-flash`, salida con esquema fijo): recibe los datos anteriores
   y devuelve `summary`, `items[]` (`article_id`, `quantity`, `priority`, `reason`) y
   `missing[]` (`description`, `jobs_count`, `reason`).
3. **Revisión y cálculo (código propio, con tests)**: descarta artículos inexistentes,
   repetidos y cantidades no positivas; calcula el costo de cada fila con el último
   precio de compra (USD × dólar venta para el equivalente en pesos; sin precio → costo
   desconocido, no suma); ordena por prioridad; acumula contra el presupuesto y marca
   cada fila como dentro o fuera.
4. **Guardado** en `ai_recommendations` (ya existe): `input_snapshot` (datos enviados),
   `output` (resultado final ya revisado), `model`. No hace falta migración.

## Archivos

| Archivo | Responsabilidad |
|---|---|
| `src/lib/recommendations/article-stats.ts` (+ test) | Estadísticas por artículo y alertas de precio |
| `src/lib/recommendations/finalize.ts` (+ test) | Revisar la salida de la IA, costos y corte de presupuesto |
| `src/lib/recommendations/types.ts` | Tipos del snapshot y del resultado |
| `src/lib/ai/gemini/purchase-advisor.ts` | Prompt, esquema y llamada a Gemini |
| `src/lib/services/recommendations.ts` | Leer datos, generar y guardar, listar guardadas |
| `src/app/(app)/recomendaciones/actions.ts` | Server action `generateRecommendationAction` |
| `src/app/(app)/recomendaciones/page.tsx` | Pantalla |
| `src/components/recommendations/*` | Generación automática / botón, vista de una recomendación |

## Tests

Funciones puras con vitest: estadísticas por artículo, alertas de precio (misma moneda,
monedas distintas, sin precio anterior, bajas ignoradas), presupuesto, revisión de la
salida de la IA (artículo inexistente, repetido, cantidad inválida), costos y corte de
presupuesto. La llamada a Gemini se prueba a mano en la app.
