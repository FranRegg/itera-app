# ITera — Sistema de gestión

Sistema web para gestionar stock, trabajos/reparaciones, finanzas/liquidez y
recomendaciones de compra con IA de ITera (venta de iPhones y servicio técnico).

Ver el diseño completo en `docs/superpowers/specs/2026-11-29-itera-design.md`.

## Stack

- Next.js 15 (App Router) + TypeScript + Tailwind CSS + shadcn/ui
- Supabase (Postgres + Auth + Storage)
- Gemini (`@google/genai`) para OCR de facturas y recomendaciones (Fase 2 y 4)
- `xlsx` para importar el histórico de trabajos (Fase 3)

## Setup

1. **Crear el proyecto en Supabase** (https://supabase.com/dashboard) si todavía no existe.
2. **Variables de entorno:** copiar `.env.example` a `.env.local` y completar con los
   valores de *Project Settings → API* de Supabase (y la API key de Gemini cuando se
   llegue a Fase 2).
3. **Aplicar la migración:** abrir el *SQL Editor* del proyecto en Supabase y correr el
   contenido de `supabase/migrations/0001_init.sql` (crea todo el esquema de las 4 fases,
   los triggers que mantienen stock y saldos, las vistas analíticas, RLS y datos semilla
   de categorías/cuentas).

   También se puede aplicar con la CLI de Supabase:

   ```bash
   npx supabase link --project-ref <tu-project-ref>
   npx supabase db push
   ```

4. **Crear los 2 usuarios** (los dueños) desde *Authentication → Users* en el dashboard
   de Supabase, con email y contraseña. El trigger `fn_handle_new_user` crea
   automáticamente su fila en `profiles`.
5. **Instalar dependencias y levantar el server:**

   ```bash
   npm install
   npm run dev
   ```

6. Abrir `http://localhost:3000`, loguearse con uno de los 2 usuarios creados.

## Estado (Fase 1 — completa)

- Esquema completo de base de datos para las 4 fases (stock, facturas/OCR, trabajos,
  finanzas, FX, recomendaciones de IA), con triggers de integridad y RLS.
- Auth con Supabase (2 usuarios, mismos permisos, middleware que protege todas las rutas).
- Módulo de Stock: catálogo por categoría, alta/edición de artículos, alertas de stock
  mínimo, registro de compras (actualiza stock y cotización USD del día automáticamente),
  ajustes manuales de stock, ficha de artículo con historial de movimientos y gráfico de
  evolución del precio de compra (USD / ARS nominal).
- Servicio de cotización USD (`dolarapi.com`) con cache diaria en `exchange_rates` y
  fallback a la última cotización conocida si la API falla.

## Próximas fases

- **Fase 2:** Carga de facturas por foto con OCR (Gemini) + pantalla de revisión y
  confirmación atómica.
- **Fase 3:** Módulo de Trabajos/Reparaciones + importador del Excel histórico.
- **Fase 4:** Módulo de Finanzas/Liquidez + motor de recomendaciones de compra con IA.
