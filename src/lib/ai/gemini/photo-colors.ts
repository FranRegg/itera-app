import "server-only";
import { Type } from "@google/genai";
import { getGeminiClient } from "./client";
import { withRetry } from "./retry";

const MODEL = "gemini-2.5-flash";

/** Sugiere de qué color (de la lista) es el producto en cada foto; null si no se puede saber. */
export async function suggestPhotoColors(
  images: { mimeType: string; data: string }[],
  colors: string[],
): Promise<(string | null)[]> {
  if (images.length === 0 || colors.length === 0) return images.map(() => null);
  const client = getGeminiClient();
  const response = await withRetry(() => client.models.generateContent({
    model: MODEL,
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `Te paso ${images.length} fotos de un producto Apple, en orden. Para cada foto decí de qué
color es el producto, eligiendo SOLO de esta lista: ${colors.join(", ")}. Si la foto muestra
varios colores o no se distingue, devolvé "". Respondé { "colors": [...] } con un valor por foto.`,
          },
          ...images.map((img) => ({ inlineData: img })),
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: { colors: { type: Type.ARRAY, items: { type: Type.STRING } } },
        required: ["colors"],
      },
    },
  }));
  const parsed = JSON.parse(response.text ?? "{}") as { colors?: string[] };
  return images.map((_, i) => {
    const c = parsed.colors?.[i]?.trim();
    return c && colors.includes(c) ? c : null;
  });
}
