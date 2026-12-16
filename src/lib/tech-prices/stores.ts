import type { CompetitorStore } from "../supabase/types";

/**
 * Avisos por tienda. Hutec: solo se lee su `productos.js` público, que es una copia de respaldo
 * de su catálogo y puede tener precios viejos. Su base de datos NO se lee (decisión del usuario).
 */
export const STORE_NOTES: Partial<Record<CompetitorStore, string>> = {
  hutec: "Hutec: se lee la lista de respaldo de su página, que puede tener precios desactualizados. Confirmá en su web antes de usarlo.",
  star: "Star Computación: publica en pesos; se pasa a dólares con el blue venta del día. Solo iPhone e iPad (en MacBook no informa capacidad).",
};
