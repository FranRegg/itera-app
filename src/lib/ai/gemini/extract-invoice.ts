import "server-only";
import { Type } from "@google/genai";
import { getGeminiClient } from "./client";
import { parseExtractionResponse, type InvoiceExtraction } from "./extraction-schema";

const MODEL = "gemini-2.5-flash";

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    invoice_date: { type: Type.STRING, description: "Fecha de la factura en formato YYYY-MM-DD" },
    currency: { type: Type.STRING, enum: ["ARS", "USD"] },
    supplier_name: { type: Type.STRING, nullable: true },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          description: { type: Type.STRING },
          quantity: { type: Type.NUMBER },
          unit_price: { type: Type.NUMBER },
        },
        required: ["description", "quantity", "unit_price"],
      },
    },
  },
  required: ["invoice_date", "currency", "items"],
};

const PROMPT = `Sos un asistente que lee facturas y remitos de compra de un
taller de venta y reparación de iPhones y PCs en Argentina (repuestos como
baterías autoprogramables, pantallas, cables/cargadores, componentes de PC).
Extraé de la imagen o PDF adjunto: la fecha de la factura, la moneda
(ARS o USD — asumí ARS si no se indica lo contrario), el nombre del
proveedor si figura, y la lista de ítems comprados con su descripción,
cantidad y precio unitario. Si un precio o cantidad no es legible, hacé la
mejor estimación posible a partir del subtotal de la línea. Respondé
únicamente el JSON pedido.`;

/** Manda el archivo de la factura a Gemini y devuelve la extracción ya parseada. */
export async function extractInvoiceFromFile(
  fileBuffer: Buffer,
  mimeType: string
): Promise<{ extraction: InvoiceExtraction; rawResponse: string }> {
  const client = getGeminiClient();

  const response = await client.models.generateContent({
    model: MODEL,
    contents: [
      {
        role: "user",
        parts: [
          { text: PROMPT },
          { inlineData: { data: fileBuffer.toString("base64"), mimeType } },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
    },
  });

  const rawResponse = response.text ?? "";
  const extraction = parseExtractionResponse(rawResponse);
  return { extraction, rawResponse };
}
