"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  confirmInvoice,
  createDraftInvoice,
  deleteDraftInvoice,
  runExtraction,
  updateInvoice,
  updateInvoiceItem,
} from "@/lib/services/invoices";
import { recalculateAutoPrices } from "@/lib/services/pricing";

export async function uploadInvoiceAction(formData: FormData) {
  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) throw new Error("Subí un archivo");

  const invoice = await createDraftInvoice(file);
  await runExtraction(invoice.id).catch((err) => {
    // La factura queda igual sin invoice_date/items y la página de revisión
    // ofrece "Reintentar extracción"; logueamos para poder diagnosticar.
    console.error(`[facturas] falló la extracción de ${invoice.id}:`, err);
  });

  revalidatePath("/facturas");
  redirect(`/facturas/${invoice.id}`);
}

export async function retryExtractionAction(invoiceId: string) {
  await runExtraction(invoiceId);
  revalidatePath(`/facturas/${invoiceId}`);
}

export async function updateInvoiceAction(invoiceId: string, formData: FormData) {
  await updateInvoice(invoiceId, {
    invoice_date: String(formData.get("invoice_date")),
    currency: formData.get("currency") as "ARS" | "USD",
    exchange_rate: Number(formData.get("exchange_rate") || 1),
    supplier_name: (formData.get("supplier_name") as string) || null,
  });
  revalidatePath(`/facturas/${invoiceId}`);
}

export async function updateInvoiceItemAction(
  invoiceId: string,
  itemId: string,
  formData: FormData
) {
  const matchStatus = formData.get("match_status") as "new" | "linked" | "ignored";
  await updateInvoiceItem(itemId, {
    raw_description: String(formData.get("raw_description")),
    quantity: Number(formData.get("quantity")),
    unit_price: Number(formData.get("unit_price")),
    match_status: matchStatus,
    article_id: matchStatus === "linked" ? (formData.get("article_id") as string) : null,
  });
  revalidatePath(`/facturas/${invoiceId}`);
}

export async function confirmInvoiceAction(invoiceId: string) {
  await confirmInvoice(invoiceId);
  await recalculateAutoPrices().catch((err) => {
    // La factura ya quedó confirmada; el recálculo se reintenta mañana o a mano.
    console.error("[facturas] falló el recálculo de precios:", err);
  });
  revalidatePath("/precios");
  revalidatePath(`/facturas/${invoiceId}`);
  revalidatePath("/facturas");
  revalidatePath("/stock");
}

export async function deleteDraftInvoiceAction(invoiceId: string) {
  await deleteDraftInvoice(invoiceId);
  revalidatePath("/facturas");
}
