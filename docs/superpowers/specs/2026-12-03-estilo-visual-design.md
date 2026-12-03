# Estilo visual "Profesional azul" — diseño

Fecha: 2026-12-03

## Objetivo

Darle más estilo a la app sin cambiar la estructura de las pantallas ni su
comportamiento. Dirección elegida: **A · Profesional azul** (limpio, tarjetas
blancas con sombra suave, acento azul). Alcance elegido: **tema + detalles**.

Fuera de alcance: barra lateral, cambios de layout, modo oscuro, consultas o
lógica de negocio nuevas.

## 1. Tema global (`src/app/globals.css`)

Reemplazar los tokens de `:root` (hoy grises neutros de shadcn) por la paleta:

- `--primary`: azul (≈ `#2563eb`), `--primary-foreground` blanco.
- `--background`: gris azulado muy claro (≈ `#f5f7fb`); `--card`/`--popover` blancos.
- `--foreground`: slate oscuro (≈ `#1e293b`); `--muted-foreground`: slate medio (≈ `#64748b`).
- `--border`/`--input`: slate claro (≈ `#e2e8f0`); `--ring`: azul.
- `--accent`/`--secondary`: azul muy claro (≈ `#eff6ff`) con texto azul.
- `--radius` levemente mayor (tarjetas ≈ 12px).

Los valores se escriben en `oklch`, como el archivo actual. El bloque `.dark`
no se toca.

## 2. Componentes base (`src/components/ui`)

- `card.tsx`: sombra suave (`shadow-sm` con tono slate) y borde sutil.
- `table.tsx`: encabezado con fondo gris claro, texto pequeño en mayúsculas y
  color atenuado; filas con un poco más de alto.

El resto (button, input, select, dialog…) toma los colores nuevos solo por los
tokens, sin editar.

El fondo de `src/app/(app)/layout.tsx` pasa de `bg-muted/20` a `bg-background`.

## 3. Piezas nuevas (`src/components/layout`)

- **`MainNav`** (client component): recibe los ítems del menú, cada uno con un
  ícono de `lucide-react`, y resalta el activo con `usePathname()` (fondo azul
  claro, texto azul, semibold). Activo = la ruta actual empieza con el `href`.
  Reemplaza el `<nav>` inline de `(app)/layout.tsx`.
- **`PageHeader`**: `title`, `description?` y `actions?` (ReactNode). Título
  `text-2xl font-semibold`, descripción atenuada, acciones a la derecha.
  Se usa en las páginas de lista de cada sección (Stock, Facturas, Trabajos,
  Finanzas, Recomendaciones, Precios, Importar Excel); el texto del
  subtítulo de cada página se mantiene.
- **`StatCard`**: `label`, `value` (string ya formateado) y `tone`
  (`blue | green | amber | slate | red`) que pinta un borde izquierdo de color.

## 4. Tarjetas de resumen

Solo con datos que la página ya calcula (sin consultas nuevas):

- **Trabajos**: En reparación (`summary.inProgress`, azul), Listos para retirar
  (`summary.ready`, verde), Saldo pendiente (`summary.pendingArs`, ámbar),
  Total cobrado (`totalCharged` de la lista filtrada, slate). Reemplazan la
  línea de texto equivalente; "Mano de obra" queda en el subtítulo.
- **Stock**: Artículos activos (`articles.length`, azul) y Con stock bajo
  (`lowStockCount`, rojo si > 0, si no slate).

Grilla responsive: 2 columnas en móvil, 4 en escritorio.

## Verificación

- `npm test` y `npx tsc --noEmit` pasan.
- Revisión manual en el navegador de cada sección: colores aplicados, menú
  marca la sección activa, tarjetas con los mismos números que antes.
