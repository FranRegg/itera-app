"use server";

import { revalidatePath } from "next/cache";
import { generateRecommendation } from "@/lib/services/recommendations";

export async function generateRecommendationAction(): Promise<{ error: string | null }> {
  try {
    await generateRecommendation();
  } catch (err) {
    console.error("[recomendaciones] no se pudo generar:", err);
    return { error: "No se pudo generar la recomendación. Probá de nuevo." };
  }
  revalidatePath("/recomendaciones");
  return { error: null };
}
