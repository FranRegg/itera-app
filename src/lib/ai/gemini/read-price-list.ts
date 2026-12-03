import "server-only";
import { Type } from "@google/genai";
import { getGeminiClient } from "./client";
import { withRetry } from "./retry";
import { parsePriceList, type PriceListItem } from "@/lib/price-list/items";

const MODEL = "gemini-2.5-flash";

const PROMPT = `Esta imagen es una lista de equipos (celulares, en general iPhone usados) de un proveedor
argentino, con su precio de costo. Devolvé una fila por equipo, en el mismo orden:
- model: el modelo tal cual ("iPhone 13", "iPhone 17 Pro Max"), sin emojis.
- storage: almacenamiento ("128GB").
- battery: porcentaje de batería como número (87), o null si no figura.
- color: el color tal cual figura, o "".
- notes: cualquier otro dato de la fila (por ejemplo "GARANTIA 10/2027"), o "".
- cost: el precio en dólares (columna DOLAR / u$d), como texto tal cual ("u$d1.190").
  Ignorá la columna de pesos.
- featured: true si la fila tiene un emoji de fuego 🔥 u otra marca de destacado.
Si una fila no tiene precio en dólares (por ejemplo "INGRESANDO"), devolvé cost "".
No inventes filas ni datos.`;

/** Lee la imagen de una lista de precios y devuelve las filas válidas. */
export async function readPriceList(image: { mimeType: string; data: string }): Promise<PriceListItem[]> {
  const client = getGeminiClient();
  const response = await withRetry(() =>
    client.models.generateContent({
      model: MODEL,
      contents: [{ role: "user", parts: [{ text: PROMPT }, { inlineData: image }] }],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  model: { type: Type.STRING },
                  storage: { type: Type.STRING },
                  battery: { type: Type.NUMBER, nullable: true },
                  color: { type: Type.STRING },
                  notes: { type: Type.STRING },
                  cost: { type: Type.STRING },
                  featured: { type: Type.BOOLEAN },
                },
                required: ["model", "storage", "cost", "featured"],
              },
            },
          },
          required: ["items"],
        },
      },
    }),
  );
  return parsePriceList(JSON.parse(response.text ?? "{}"));
}
