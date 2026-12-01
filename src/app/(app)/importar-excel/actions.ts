"use server";

import { revalidatePath } from "next/cache";
import { extractClientNames } from "@/lib/ai/gemini/extract-client-names";
import {
  confirmStockImport,
  confirmTrabajosImport,
  findAlreadyImported,
  type ConfirmedStockRow,
  type ConfirmedTrabajoRow,
} from "@/lib/import/commit-import";

export async function findAlreadyImportedAction(input: { stock: string[]; jobs: string[] }) {
  return findAlreadyImported(input);
}

export async function suggestClientNamesAction(descriptions: string[]): Promise<(string | null)[]> {
  if (descriptions.length === 0) return [];
  return extractClientNames(descriptions);
}

export async function confirmStockImportAction(rows: ConfirmedStockRow[]) {
  const result = await confirmStockImport(rows);
  revalidatePath("/stock");
  return result;
}

export async function confirmTrabajosImportAction(rows: ConfirmedTrabajoRow[]) {
  const result = await confirmTrabajosImport(rows);
  revalidatePath("/trabajos");
  return result;
}
