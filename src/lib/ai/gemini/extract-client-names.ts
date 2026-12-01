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
      client_name: { type: Type.STRING, nullable: true },
    },
    required: ["index"],
  },
};

const PROMPT = `Te paso una lista numerada de descripciones de trabajos de
un taller de reparación y venta de iPhones/PCs en Argentina. Para cada una,
si el texto menciona el nombre de una persona como cliente o comprador
(ej. "a Gustavo Brambilla", "Rami", "Isa"), devolvé ese nombre en
"client_name". Si no se menciona ningún nombre de persona, devolvé
client_name: null. Respondé un array JSON con un objeto por línea,
"index" igual al número de la lista (empezando en 0).`;

/**
 * Manda TODAS las descripciones en una sola llamada (no una por fila) y
 * devuelve el nombre sugerido por índice, o null si no se pudo determinar.
 */
export async function extractClientNames(descriptions: string[]): Promise<(string | null)[]> {
  const client = getGeminiClient();
  const numbered = descriptions.map((d, i) => `${i}: ${d}`).join("\n");

  const response = await client.models.generateContent({
    model: MODEL,
    contents: [{ role: "user", parts: [{ text: `${PROMPT}\n\n${numbered}` }] }],
    config: {
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
    },
  });

  const raw = response.text ?? "[]";
  const parsed = JSON.parse(raw) as Array<{ index: number; client_name?: string | null }>;

  const result = new Array<string | null>(descriptions.length).fill(null);
  for (const item of parsed) {
    if (item.index >= 0 && item.index < result.length) {
      result[item.index] = item.client_name ?? null;
    }
  }
  return result;
}
