import "server-only";
import { Type } from "@google/genai";
import { getGeminiClient } from "./client";

const MODEL = "gemini-2.5-flash";

const RESPONSE_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      index: { type: Type.INTEGER },
      category: { type: Type.STRING },
    },
    required: ["index", "category"],
  },
};

const PROMPT = `Sos el encargado del catálogo de una tienda de accesorios y reparación de
celulares y computadoras en Argentina. Te paso categorías existentes y una lista numerada de
artículos. Asigná a cada artículo UNA categoría corta en español y en plural (ej. "Fundas",
"Cargadores", "Cables", "Baterías", "Vidrios templados", "iPhone", "iPad", "MacBook").
Usá una categoría existente si encaja; si no, proponé una nueva. Devolvé un array JSON con
{ index, category } por artículo, con index igual al número de la lista.`;

/** Una sola llamada para todos los artículos. Devuelve la categoría sugerida por índice ("" si no vino). */
export async function suggestCategories(names: string[], existing: string[]): Promise<string[]> {
  if (names.length === 0) return [];
  const client = getGeminiClient();
  const list = names.map((n, i) => `${i}: ${n}`).join("\n");
  const existingText = existing.length > 0 ? existing.join(", ") : "(ninguna)";

  const response = await client.models.generateContent({
    model: MODEL,
    contents: [
      {
        role: "user",
        parts: [{ text: `${PROMPT}\n\nCategorías existentes: ${existingText}\n\nArtículos:\n${list}` }],
      },
    ],
    config: { responseMimeType: "application/json", responseSchema: RESPONSE_SCHEMA },
  });

  const parsed = JSON.parse(response.text ?? "[]") as { index: number; category: string }[];
  const result = names.map(() => "");
  for (const p of parsed) {
    if (p.index >= 0 && p.index < names.length) result[p.index] = p.category.trim();
  }
  return result;
}
