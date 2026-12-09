import "server-only";
import { Type } from "@google/genai";
import { getGeminiClient } from "./client";
import { withRetry } from "./retry";
import { parseDraft, type ProductDraft } from "../../web-products/draft";
import { pagesFor } from "../../web-products/sources";

const MODEL = "gemini-2.5-flash";

export type ResearchSource = { title: string; url: string };

const RESEARCH_PROMPT = (model: string, urls: string[]) => `Sos el encargado del catálogo de una tienda de
productos Apple nuevos en Argentina. ${
  urls.length
    ? `Leé ${urls.length > 1 ? "estas páginas" : "esta página"}: ${urls.join(" y ")}, y sacá de ahí los datos del modelo "${model}".`
    : `Buscá en la web los datos OFICIALES del modelo "${model}" (preferí apple.com o samsung.com y medios de tecnología confiables).`
} Escribí en español un informe con:
- familia (iPhone, iPad, MacBook, Samsung Galaxy o AirPods) y nombre comercial exacto;
- capacidades de almacenamiento disponibles (no aplica a AirPods);
- colores oficiales (con el nombre que se usa en Argentina si es habitual, si no el oficial en inglés);
- tamaños de pantalla si hay más de uno (iPad, MacBook) y opciones de memoria RAM (MacBook);
- datos técnicos clave: chip, RAM, pantalla, cámaras, batería, conectividad, sistema operativo;
- 3 o 4 destacados de venta.
Si un dato no aparece en ${urls.length ? "las páginas" : "las fuentes"}, NO lo inventes: escribí "sin confirmar".`;

/** La búsqueda en Google no está disponible (plan gratuito de Gemini): hay que pasar un link. */
export class SearchUnavailableError extends Error {
  constructor() {
    super(
      "La búsqueda en Google no está habilitada en tu plan de Gemini. Pegá el link de la ficha técnica (por ejemplo, la página de especificaciones de apple.com).",
    );
    this.name = "SearchUnavailableError";
  }
}

const isQuotaError = (err: unknown) => /429|RESOURCE_EXHAUSTED/.test(err instanceof Error ? err.message : String(err));

/**
 * Paso 1: informe con fuentes. Con link, Gemini lee esa página (gratis); sin link, busca en
 * Google (requiere facturación activa en Google AI Studio: si no está, SearchUnavailableError).
 */
export async function researchProduct(
  model: string,
  url: string | null = null,
): Promise<{ report: string; sources: ResearchSource[] }> {
  const client = getGeminiClient();
  const urls = url ? pagesFor(url) : [];
  let response;
  try {
    response = await withRetry(() => client.models.generateContent({
      model: MODEL,
      contents: [{ role: "user", parts: [{ text: RESEARCH_PROMPT(model, urls) }] }],
      config: { tools: [url ? { urlContext: {} } : { googleSearch: {} }] },
    }));
  } catch (err) {
    if (!url && isQuotaError(err)) throw new SearchUnavailableError();
    throw err;
  }
  const report = (response.text ?? "").trim();
  if (!report) throw new Error("La IA no devolvió datos del producto");
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const seen = new Set<string>();
  const sources: ResearchSource[] = urls.map((u) => ({ title: u, url: u }));
  for (const u of urls) seen.add(u);
  for (const c of chunks) {
    const url = c.web?.uri;
    if (!url || seen.has(url)) continue;
    seen.add(url);
    sources.push({ title: c.web?.title ?? url, url });
  }
  return { report, sources };
}

// Fichas reales de la web (recortadas) como ejemplo de estilo.
const STYLE_EXAMPLES = `Ejemplo 1 (iPhone 17 Pro Max):
Memoria RAM: 12 GB. ESIM integrada y SIM física: activa tu iPhone con mayor flexibilidad, ideal para viajar con seguridad y comodidad.

Diseño unibody de aluminio forjado en caliente, pensado para ofrecer máximo rendimiento y resistencia. Ceramic Shield en la parte frontal y trasera, con hasta 4x más resistencia a golpes y 3x más a rayones.

Ejemplo 2 (MacBook Air M5 13"):
Procesador: Apple Chip M5. Nombre del sistema operativo: macOS. Capacidad total del módulo de memoria RAM: 16 GB. Resolución de la pantalla: 2560 px x 1664 px.

CON LOS SUPERPODERES DEL CHIP M5 — Más rendimiento y fluidez para multitarea y proyectos creativos, con IA avanzada integrada.

HASTA 18 HORAS DE BATERÍA — Trabaja, estudia o crea todo el día sin preocuparte por cargarla.`;

const STRUCTURE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    name: { type: Type.STRING },
    family: { type: Type.STRING, enum: ["iphone", "ipad", "macbook", "samsung", "airpods"] },
    storages: { type: Type.ARRAY, items: { type: Type.STRING } },
    colors: { type: Type.ARRAY, items: { type: Type.STRING } },
    screens: { type: Type.ARRAY, items: { type: Type.STRING } },
    rams: { type: Type.ARRAY, items: { type: Type.STRING } },
    description: { type: Type.STRING },
  },
  required: ["name", "family", "storages", "colors", "screens", "rams", "description"],
};

/** Paso 2: convierte el informe en los campos del borrador, con la descripción en el estilo de la tienda. */
export async function structureProduct(model: string, report: string): Promise<ProductDraft> {
  const client = getGeminiClient();
  const prompt = `Con el informe de abajo sobre "${model}", completá los campos:
- name: nombre comercial (ej. "iPhone 18 Pro Max", "iPad Air M4", "MacBook Air M5 13\\"", "Samsung Galaxy S26 Ultra", "AirPods Pro 3").
- family: iphone, ipad, macbook, samsung (celulares Samsung Galaxy) o airpods.
- storages: capacidades como "256GB" o "1TB". En airpods, vacío.
- colors: nombres de colores. En airpods, vacío.
- screens: pulgadas ("11", "13") SOLO si el mismo producto se vende en varios tamaños; si no, vacío.
- rams: GB de RAM ("16", "24") SOLO si es MacBook y hay varias opciones; si no, vacío.
- description: descripción de venta en español, con el estilo de los ejemplos: primero un
  párrafo con datos clave ("Dato: valor."), después 3 o 4 párrafos con un título en mayúsculas,
  un guion largo y una frase. Párrafos separados por una línea en blanco. Sin emojis ni precios.
  Usá SOLO datos del informe; omití lo que diga "sin confirmar".

${STYLE_EXAMPLES}

Informe:
${report}`;
  const response = await withRetry(() => client.models.generateContent({
    model: MODEL,
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    config: { responseMimeType: "application/json", responseSchema: STRUCTURE_SCHEMA },
  }));
  return parseDraft(JSON.parse(response.text ?? "{}"), { partial: true });
}
