# Hojas de recepción y garantía — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> Por pedido del usuario (eficiencia de tokens) el plan fija archivos, firmas y casos de test;
> el código se escribe una sola vez al implementar, con TDD.

**Goal:** Datos de recepción en cada trabajo y dos hojas A4 imprimibles (recepción con talón, garantía de 60 días) generadas desde la ficha del trabajo.

**Architecture:** Reglas puras en `src/lib/jobs/` (recepción, garantía, cláusulas). Los datos nuevos se guardan con un `update` aparte de `jobs` después de `fn_create_job` / `fn_update_job` (no se tocan esas funciones). Las hojas son rutas fuera del layout de la app (`src/app/imprimir/...`) con CSS de impresión.

**Tech Stack:** Next.js 16 (server components, server actions), Supabase, Tailwind v4, vitest.

Spec: `docs/superpowers/specs/2026-12-03-hojas-recepcion-garantia-design.md`. Rama: `hojas-trabajo`.

---

## Hallazgo

`JobFormInput` no tiene teléfono, tipo de equipo, modelo ni IMEI, aunque `jobs` tiene
`client_phone`, `device_type`, `device_model`, `imei` (los llena la importación). Se agregan al
formulario en la sección "Equipo y recepción" y se guardan junto con los datos de recepción.

## Task 1: Migración y tipos

- `supabase/migrations/0016_hojas_trabajo.sql`:
  ```sql
  alter table public.jobs
    add column job_number bigint,
    add column delivered_at date,
    add column part_type text check (part_type in ('original', 'alternative', 'na')),
    add column intake jsonb,
    add column unlock_code text;
  -- numerar los existentes por fecha de creación
  with n as (select id, row_number() over (order by created_at, id) as rn from public.jobs)
  update public.jobs j set job_number = n.rn from n where n.id = j.id;
  create sequence public.jobs_job_number_seq owned by public.jobs.job_number;
  select setval('public.jobs_job_number_seq', coalesce((select max(job_number) from public.jobs), 0) + 1, false);
  alter table public.jobs alter column job_number set default nextval('public.jobs_job_number_seq');
  alter table public.jobs alter column job_number set not null;
  create unique index jobs_job_number_key on public.jobs (job_number);
  -- trabajos ya entregados: la entrega se aproxima con la última actualización
  update public.jobs set delivered_at = (updated_at at time zone 'America/Argentina/Buenos_Aires')::date
    where status = 'delivered' and delivered_at is null;
  ```
- `types.ts`: `Job` gana `job_number: number; delivered_at: string | null; part_type: PartType | null; intake: JobIntake | null; unlock_code: string | null`. `PartType = "original" | "alternative" | "na"`.
- Commit `feat: esquema de hojas de trabajo`.

## Task 2: Recepción (TDD) — `src/lib/jobs/intake.ts`

- Tipos `JobIntake` (como en el spec), constantes de opciones con etiquetas:
  `SCREEN_OPTIONS`, `BODY_OPTIONS`, `CAMERA_OPTIONS`, `FUNCTIONS` (tactil, face_id, camaras, microfono, parlante, carga, botones, wifi, senal), `ACCESSORIES` (cargador, cable, funda, chip, caja).
- `EMPTY_INTAKE`.
- `normalizeIntake(raw: unknown): JobIntake` — filtra valores desconocidos, recorta textos (máx. 300), defaults.
- `isIntakeEmpty(i): boolean`.
- `intakeLines(i): { label: string; value: string }[]` — para la hoja y la ficha ("Enciende: Sí", "Pantalla: Rayada", "No funciona: Face ID, Carga", "Accesorios: Cargador, Funda, Otro: lápiz", "Informó código: Sí").
- Tests: normaliza valores inválidos; vacío; líneas con y sin datos; nunca incluye el código.
- Commit `feat: control de recepción de trabajos`.

## Task 3: Garantía (TDD) — `src/lib/jobs/warranty.ts` + `warranty-terms.ts`

- `WARRANTY_DAYS = 60`.
- `addDays(isoDate, days): string` (fechas `YYYY-MM-DD`, sin zona horaria).
- `deliveryUpdate(job: { delivered_at; warranty_until }, today: string)` → `{ delivered_at, warranty_until, unlock_code: null }` respetando valores ya cargados.
- `warrantyClauses(partType)` → `{ covers: string[]; excludes: string[]; conditions: string[] }`; la de pieza no original solo con `alternative`.
- `PART_TYPE_LABELS`.
- Tests: entrega sin datos → hoy y hoy+60; con garantía manual → se respeta; código siempre null; `addDays` cruza mes/año; cláusula condicional.
- Commit `feat: reglas de garantía`.

## Task 4: Guardado

- `src/lib/jobs/job-input.ts`: `JobFormInput` gana `sheet: JobSheetInput` = `{ clientPhone; deviceType; deviceModel; imei; partType: PartType | null; intake: JobIntake; unlockCode: string; warrantyUntil: string }`; `validateJobInput` devuelve además `sheet` validado (`JobSheetPayload` con columnas: `client_phone, device_type, device_model, imei, part_type, intake, unlock_code, warranty_until?`). IMEI: solo dígitos, 15 (si no vacío) — si no, error "El IMEI tiene 15 números". Tests nuevos en `job-input.test.ts`.
- `src/lib/services/jobs.ts`: `updateJobSheet(jobId, sheet)`; `createJob`/`updateJob` llaman a `updateJobSheet` después del RPC. `updateJobStatus`: si pasa a `delivered`, lee `delivered_at, warranty_until` y aplica `deliveryUpdate` en el mismo `update`.
- Commit `feat: guardar datos de recepción y entrega`.

## Task 5: Formulario y ficha

- `new-job-form.tsx`: sección "Equipo y recepción" (teléfono, tipo de equipo con datalist iPhone/iPad/MacBook/Samsung/Otro, modelo, IMEI, selects de estado, casillas de funciones y accesorios, "otros", comentario, "informó el código" + campo de código tipo password con "mostrar", repuesto). En edición, inicializa desde el trabajo y muestra "Garantía hasta" si está entregado.
- `trabajos/[id]/page.tsx`: "Trabajo N° X" en el título; tarjeta "Equipo y recepción" con `intakeLines`, código (oculto, botón "mostrar" — componente cliente `UnlockCode`), repuesto, entrega y garantía; botones "Imprimir recepción" y "Imprimir garantía" (si `delivered`) que abren `/imprimir/trabajos/[id]/...` en pestaña nueva.
- Commit `feat: recepción en el formulario y la ficha del trabajo`.

## Task 6: Hojas de impresión

- `src/app/imprimir/layout.tsx`: layout mínimo (sin menú), fondo blanco, `@page { size: A4; margin: 12mm }` y `.no-print { display: none }` en `@media print` (en `src/app/imprimir/print.css`).
- `src/components/print/sheet-header.tsx`: logo (`/logo.png`), "Itera", WhatsApp 341 305-5256, @itera.soft, iterarg.com (constantes en `src/lib/shop-info.ts`).
- `src/components/print/print-button.tsx` (cliente, `window.print()`, clase `no-print`).
- `src/app/imprimir/trabajos/[id]/recepcion/page.tsx` y `.../garantia/page.tsx` (server, `getJob`, `notFound`), según el spec. Garantía de un trabajo no entregado → mensaje "El trabajo todavía no se entregó".
- Verificar que `proxy.ts` proteja `/imprimir` (matcher).
- Commit `feat: hojas de recepción y garantía`.

## Task 7: Verificación

- `npm test`, `npx tsc --noEmit`, `npx eslint src`.
- Usuario: correr `0016`; reiniciar dev limpio; crear trabajo con recepción → imprimir recepción; marcar entregado → código borrado, garantía = entrega + 60 → imprimir garantía; guardar PDF.
- Con OK: merge a `master`, push, borrar rama.
