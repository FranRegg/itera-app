import { z } from "zod";
import type { AdvisorInput, AdvisorOutput } from "./types";

const outputSchema = z.object({
  summary: z.string(),
  items: z
    .array(
      z.object({
        article_id: z.string(),
        quantity: z.number(),
        priority: z.enum(["urgente", "conviene", "puede_esperar"]),
        reason: z.string(),
      })
    )
    .default([]),
  missing: z
    .array(z.object({ description: z.string(), jobs_count: z.number(), reason: z.string() }))
    .default([]),
});

/** Valida el JSON de Gemini. Tira si no tiene la forma esperada. */
export function parseAdvisorResponse(jsonText: string): AdvisorOutput {
  return outputSchema.parse(JSON.parse(jsonText));
}

export function buildAdvisorPrompt(input: AdvisorInput): string {
  const articles = input.articles
    .map((a) =>
      JSON.stringify({
        id: a.id,
        nombre: a.name,
        stock: a.stock,
        compras_12m: a.purchases12m,
        unidades_compradas_12m: a.unitsBought12m,
        ultimo_precio: a.lastPrice ? `${a.lastPrice.currency} ${a.lastPrice.amount} (${a.lastPrice.date})` : null,
        consumo_real_90d: a.consumed90d,
        consumo_real_12m: a.consumed365d,
        precio_tienda: a.storePrice ? `${a.storePrice.currency} ${a.storePrice.amount}` : null,
      })
    )
    .join("\n");
  const jobs = input.jobs.map((j) => `${j.date}: ${j.description}`).join("\n");

  return `Sos el asesor de compras de un taller de reparación de iPhones y PCs en Argentina.
Hoy es ${input.today}. Tienen ${input.budgetArs} pesos disponibles para comprar repuestos.
Dólar venta de hoy: ${input.dolarVenta ?? "desconocido"}.

Cómo deducir la demanda: el consumo real registrado es reciente y escaso, así que
estimá cuánto se usa cada repuesto leyendo las descripciones de los trabajos del
último año (por ejemplo "cambio de batería iPhone 11" usa una batería de iPhone 11)
y mirando qué artículos se compran seguido. Si hay consumo real, dale más peso.

Qué devolver:
- "items": artículos del stock para comprar. Usá SOLO ids de la lista de artículos.
  "quantity" en unidades, para cubrir uno o dos meses de trabajo. "priority":
  "urgente" (se usa seguido y queda poco o nada), "conviene" o "puede_esperar".
  "reason": una línea concreta, con números (trabajos que lo usaron, stock que queda).
  No incluyas artículos que no hace falta reponer.
- "missing": repuestos que aparecen varias veces en los trabajos y no están en la
  lista de artículos. "description" del repuesto, "jobs_count" cantidad de trabajos
  que lo mencionan, "reason" una línea.
- "summary": 3 a 5 líneas en español rioplatense con lo más importante. No calcules
  totales de plata: los calcula el sistema.

"precio_tienda" es el precio actual en la página de un proveedor (si se sigue). Si es
bastante más alto que el último precio de compra, mencionalo en el motivo.

Artículos (uno por línea, JSON):
${articles}

Trabajos del último año (fecha: descripción):
${jobs}`;
}
