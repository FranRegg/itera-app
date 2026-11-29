import { z } from "zod";

const itemSchema = z.object({
  description: z.string().min(1),
  quantity: z.number().positive(),
  unit_price: z.number().nonnegative(),
});

const extractionSchema = z.object({
  invoice_date: z.string().min(1),
  currency: z.enum(["ARS", "USD"]),
  supplier_name: z.string().nullable().optional(),
  items: z.array(itemSchema),
});

export type ExtractedItem = z.infer<typeof itemSchema>;
export type InvoiceExtraction = {
  invoice_date: string;
  currency: "ARS" | "USD";
  supplier_name: string | null;
  items: ExtractedItem[];
};

/** Parsea y valida el JSON que devuelve Gemini para una factura. Tira si no matchea el shape esperado. */
export function parseExtractionResponse(jsonText: string): InvoiceExtraction {
  const raw: unknown = JSON.parse(jsonText);
  const parsed = extractionSchema.parse(raw);
  return { ...parsed, supplier_name: parsed.supplier_name ?? null };
}
