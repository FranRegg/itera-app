import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createArticle } from "@/lib/services/stock";
import { findBestArticleMatch } from "@/lib/services/invoice-matching";
import { extractInvoiceFromFile } from "@/lib/ai/gemini/extract-invoice";
import type { Invoice, InvoiceItem } from "@/lib/supabase/types";

export type InvoiceWithItems = Invoice & { items: InvoiceItem[] };

export async function listInvoices(): Promise<Invoice[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("invoices")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data as Invoice[];
}

export async function getInvoiceWithItems(id: string): Promise<InvoiceWithItems | null> {
  const supabase = await createClient();
  const { data: invoice, error } = await supabase
    .from("invoices")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!invoice) return null;

  const { data: items, error: itemsError } = await supabase
    .from("invoice_items")
    .select("*")
    .eq("invoice_id", id)
    .order("created_at", { ascending: true });
  if (itemsError) throw itemsError;

  return { ...(invoice as Invoice), items: items as InvoiceItem[] };
}

/** Sube el archivo y crea la factura en borrador, sin ítems todavía. */
export async function createDraftInvoice(file: File): Promise<Invoice> {
  const supabase = await createClient();

  const { data: invoice, error } = await supabase
    .from("invoices")
    .insert({ status: "draft", currency: "ARS" })
    .select("*")
    .single();
  if (error) throw error;

  const storagePath = `${invoice.id}/${Date.now()}-${file.name}`;
  const { error: uploadError } = await supabase.storage
    .from("invoices")
    .upload(storagePath, file, { upsert: true });
  if (uploadError) throw uploadError;

  const { data: updated, error: updateError } = await supabase
    .from("invoices")
    .update({ storage_path: storagePath })
    .eq("id", invoice.id)
    .select("*")
    .single();
  if (updateError) throw updateError;

  return updated as Invoice;
}

/** Corre (o reintenta) la extracción con Gemini sobre el archivo ya subido, y guarda los ítems detectados. */
export async function runExtraction(invoiceId: string): Promise<void> {
  const supabase = await createClient();

  const { data: invoice, error } = await supabase
    .from("invoices")
    .select("*")
    .eq("id", invoiceId)
    .single();
  if (error) throw error;
  if (!invoice.storage_path) throw new Error("La factura no tiene archivo subido");

  const { data: fileBlob, error: downloadError } = await supabase.storage
    .from("invoices")
    .download(invoice.storage_path);
  if (downloadError) throw downloadError;

  const fileBuffer = Buffer.from(await fileBlob.arrayBuffer());
  const mimeType = fileBlob.type || "application/octet-stream";

  const { extraction, rawResponse } = await extractInvoiceFromFile(fileBuffer, mimeType);

  const { data: activeArticles, error: articlesError } = await supabase
    .from("articles")
    .select("id, name")
    .eq("is_active", true);
  if (articlesError) throw articlesError;

  // Limpia ítems de un intento anterior (p.ej. al reintentar extracción).
  await supabase.from("invoice_items").delete().eq("invoice_id", invoiceId);

  const itemsToInsert = extraction.items.map((item) => {
    const matchedArticleId = findBestArticleMatch(item.description, activeArticles ?? []);
    return {
      invoice_id: invoiceId,
      article_id: matchedArticleId,
      raw_description: item.description,
      quantity: item.quantity,
      unit_price: item.unit_price,
      match_status: matchedArticleId ? ("linked" as const) : ("new" as const),
    };
  });

  if (itemsToInsert.length > 0) {
    const { error: insertError } = await supabase.from("invoice_items").insert(itemsToInsert);
    if (insertError) throw insertError;
  }

  const { error: updateError } = await supabase
    .from("invoices")
    .update({
      invoice_date: extraction.invoice_date,
      currency: extraction.currency,
      supplier_name: extraction.supplier_name,
      ocr_raw: JSON.parse(rawResponse),
    })
    .eq("id", invoiceId);
  if (updateError) throw updateError;
}

export async function updateInvoice(
  id: string,
  input: { invoice_date: string; currency: "ARS" | "USD"; exchange_rate: number; supplier_name: string | null }
) {
  const supabase = await createClient();
  const { error } = await supabase.from("invoices").update(input).eq("id", id);
  if (error) throw error;
}

export async function updateInvoiceItem(
  id: string,
  input: {
    raw_description: string;
    quantity: number;
    unit_price: number;
    match_status: "new" | "linked" | "ignored";
    article_id: string | null;
  }
) {
  const supabase = await createClient();
  const { error } = await supabase.from("invoice_items").update(input).eq("id", id);
  if (error) throw error;
}

/**
 * Confirma la factura: crea un artículo por cada ítem 'new' (no ignorado),
 * y llama a la función atómica fn_confirm_invoice (ya creada en Fase 1) para
 * generar los stock_movements de todos los ítems 'linked' y marcar la
 * factura como confirmada.
 */
export async function confirmInvoice(invoiceId: string): Promise<void> {
  const supabase = await createClient();

  const { data: items, error } = await supabase
    .from("invoice_items")
    .select("*")
    .eq("invoice_id", invoiceId)
    .eq("match_status", "new");
  if (error) throw error;

  for (const item of (items as InvoiceItem[]) ?? []) {
    const article = await createArticle({ name: item.raw_description });
    const { error: linkError } = await supabase
      .from("invoice_items")
      .update({ article_id: article.id, match_status: "linked" })
      .eq("id", item.id);
    if (linkError) throw linkError;
  }

  const { error: confirmError } = await supabase.rpc("fn_confirm_invoice", {
    p_invoice_id: invoiceId,
  });
  if (confirmError) throw confirmError;
}

/**
 * Borra una factura en borrador (los ítems caen por cascade) y su archivo.
 * El filtro por status garantiza que una confirmada, que ya movió stock, no se borre.
 * Primero la fila y después el archivo: si falla el archivo queda huérfano, pero
 * nunca una factura viva sin su archivo.
 */
export async function deleteDraftInvoice(invoiceId: string): Promise<void> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("invoices")
    .delete()
    .eq("id", invoiceId)
    .eq("status", "draft")
    .select("storage_path");
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error("La factura no existe o ya está confirmada");
  }

  const storagePath = data[0].storage_path as string | null;
  if (storagePath) {
    const { error: removeError } = await supabase.storage.from("invoices").remove([storagePath]);
    if (removeError) {
      console.error(`[facturas] no se pudo borrar el archivo ${storagePath}:`, removeError);
    }
  }
}
