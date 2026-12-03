import "server-only";
import { Type } from "@google/genai";
import { getGeminiClient } from "./client";
import { withRetry } from "./retry";
import { parseListResponse, parseProductResponse, type PageReading } from "@/lib/prices/ai-response";

const MODEL = "gemini-2.5-flash";
const MAX_TEXT = 60_000;

const PRODUCT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    found: { type: Type.BOOLEAN },
    name: { type: Type.STRING, nullable: true },
    price: { type: Type.NUMBER, nullable: true },
    currency: { type: Type.STRING, nullable: true },
  },
  required: ["found"],
};

const LIST_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    products: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          price: { type: Type.NUMBER },
          currency: { type: Type.STRING },
          url: { type: Type.STRING },
        },
        required: ["name", "price", "currency", "url"],
      },
    },
  },
  required: ["products"],
};

const PRICE_RULES = `Los precios de tiendas argentinas se escriben como "$31.600,00" (punto de
miles, coma decimal): devolvé el número 31600. "currency" es "ARS" para pesos o "USD"
para dólares (US$, USD, u$s). Si hay precio de lista y precio de oferta, usá el que se
paga (el de oferta). No inventes precios: si no está, no lo pongas.`;

async function ask(prompt: string, schema: object): Promise<string> {
  // Gemini a veces responde 503 ("high demand"): se reintenta antes de dar error.
  const response = await withRetry(() =>
    getGeminiClient().models.generateContent({
      model: MODEL,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: { responseMimeType: "application/json", responseSchema: schema },
    }),
  );
  return response.text ?? "{}";
}

/** Página de un solo producto sin etiquetas de precio: Gemini lee el texto. */
export async function readProductWithAi(text: string, url: string): Promise<PageReading | null> {
  const prompt = `Este es el texto de la página de UN producto de una tienda online.
Devolvé su nombre y su precio. Si la página no muestra un precio, devolvé found: false.
${PRICE_RULES}

Página: ${url}
---
${text.slice(0, MAX_TEXT)}`;
  return parseProductResponse(await ask(prompt, PRODUCT_SCHEMA), url);
}

/** Listado (tienda, categoría o búsqueda): Gemini devuelve cada producto con precio. */
export async function readListWithAi(text: string, url: string): Promise<PageReading[]> {
  const prompt = `Este es el texto de un listado de productos de una tienda online (una
categoría o una búsqueda). Los links aparecen como "texto [url]". Devolvé cada producto
que muestre precio, con su nombre, precio, moneda y la URL de SU página (la [url] que
acompaña al producto). Ignorá menús, banners y productos sin precio.
${PRICE_RULES}

Página: ${url}
---
${text.slice(0, MAX_TEXT)}`;
  return parseListResponse(await ask(prompt, LIST_SCHEMA), url);
}
