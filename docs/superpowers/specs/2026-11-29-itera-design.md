# ITera — Sistema de gestión de stock, trabajos, finanzas e IA

**Fecha:** 2026-11-29
**Estado:** Aprobado

## 1. Contexto

ITera es un emprendimiento de venta de iPhones y servicio técnico (iPhones y PCs) que hoy
gestiona stock, trabajos/reparaciones y caja en planillas de Excel manuales. Esta app las
reemplaza con un sistema web único, usado por los 2 dueños (mismos permisos para ambos,
con registro de quién hizo cada movimiento).

## 2. Stack

- **Frontend:** Next.js 15 (App Router) + TypeScript + Tailwind CSS + shadcn/ui
- **Backend/DB/Auth/Storage:** Supabase Cloud (Postgres + Auth + Storage)
- **IA:** Gemini (`@google/genai`) — OCR de facturas y asesor de compras
- **Importación:** `xlsx` (SheetJS) para migrar el histórico de trabajos
- **Cotización USD:** `dolarapi.com` con cache diario en tabla propia y fallback manual

## 3. Arquitectura

```
Next.js (Server Components / Server Actions — toda escritura pasa por acá)
├── lib/services/*   lógica de negocio (stock, finanzas, rotación)
├── lib/ai/gemini/*  OCR de facturas + asesor de compras
├── lib/import/xlsx/* parseo y mapeo de Excel
└── lib/fx/*         cotización USD (API + cache + fallback manual)

Supabase: Postgres (tablas + triggers + vistas) / Auth (2 usuarios) / Storage (bucket invoices/)
```

**Principio de integridad:** `articles.stock_actual` y `accounts.balance` nunca se editan
directamente — los mantiene un trigger de Postgres a partir de libros de solo-append
(`stock_movements`, `transactions`). Operaciones compuestas (confirmar factura, importar
Excel) corren en funciones SQL `SECURITY DEFINER` atómicas.

**Monedas:** cada movimiento guarda `amount` + `currency` + `exchange_rate` del día +
`amount_usd` calculado. Los históricos de precio se muestran en USD por defecto (comparable
pese a la inflación en ARS), con toggle a ARS nominal.

## 4. Esquema de base de datos

### Catálogo y stock
- `profiles` (id→auth.users, full_name)
- `categories` (name, slug, sort_order)
- `suppliers` (name, notes)
- `articles` (sku, name, category_id, stock_actual*, stock_minimo, unit, last_cost_amount,
  last_cost_currency, last_cost_usd*, is_active)
- `stock_movements` (article_id, type: purchase/sale/job_consumption/adjustment/return,
  quantity_delta con signo, unit_price, currency, exchange_rate, unit_price_usd,
  movement_date, invoice_id?, job_id?, note, created_by)

El historial de precios de compra es la vista `v_purchase_price_history` sobre
`stock_movements` (type='purchase') — no se duplica en otra tabla.

### Facturas (OCR — Fase 2)
- `invoices` (supplier_id?, invoice_date, total_amount, currency, exchange_rate,
  storage_path, ocr_raw jsonb, status: draft/confirmed, created_by)
- `invoice_items` (invoice_id, article_id?, raw_description, quantity, unit_price,
  match_status: new/linked/ignored)

### Trabajos (Fase 3)
- `jobs` (job_date, client_name, client_phone, device_type, device_model, imei, deposit_amount,
  deposit_currency, description, labor_price, total_charged, currency, exchange_rate,
  account_id, status, warranty_until, import_hash)
- `job_parts` (job_id, article_id, quantity, unit_cost_usd)

`import_hash` da idempotencia al importador de Excel (reimportar no duplica).
`imei` identifica el equipo; `deposit_amount`/`deposit_currency` registran la seña cobrada
al recibir el equipo (se resta del `total_charged` al momento de cobro final).

### Finanzas (Fase 4)
- `accounts` (name, kind: efectivo/billetera/banco/usd_billete, currency, balance*, sort_order)
- `transactions` (account_id, direction: in/out, amount, currency, exchange_rate, category,
  description, job_id?, invoice_id?, transfer_group_id?, tx_date, created_by)

Transferencias/conversión USD = dos filas con el mismo `transfer_group_id`.

### FX e IA
- `exchange_rates` (date unique, source, usd_ars_buy, usd_ars_sell, is_manual)
- `ai_recommendations` (generated_at, input_snapshot jsonb, output jsonb, model)

### Vistas analíticas
`v_purchase_price_history`, `v_article_rotation`, `v_low_stock`, `v_liquidity`,
`v_job_margins`.

### RLS
Todas las tablas: política única para rol `authenticated` → full access.
`created_by DEFAULT auth.uid()` en cada tabla relevante, solo a fines de auditoría
(ambos dueños ven y editan todo).

## 5. Fases

1. **Fase 1 (esta entrega):** Scaffold + Auth + migraciones de todo el esquema + módulo
   Stock completo (CRUD, alertas de stock mínimo, ficha con historial y gráfico de precio
   de compra) + servicio de cotización USD.
2. **Fase 2:** OCR de facturas con Gemini (upload/cámara → extracción → revisión y mapeo →
   confirmación atómica).
3. **Fase 3:** Trabajos + descuento automático de stock + importador Excel (previsualización,
   mapeo de columnas, deduplicación por `import_hash`).
4. **Fase 4:** Finanzas (cuentas, transferencias, conversión USD, patrimonio líquido) +
   motor de recomendaciones de compra con IA.

Todas las tablas se crean en Fase 1, aunque la UI de esa fase cubra solo Stock, para evitar
migrar el esquema con datos reales ya cargados.

## 6. Fuera de alcance (por ahora)

- Roles/permisos diferenciados (los 2 dueños tienen acceso idéntico).
- Multi-tenant / más usuarios.
- Conversión automática de divisas vía proveedor pago (se usa dolarapi.com, gratuito).
