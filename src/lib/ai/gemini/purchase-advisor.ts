import "server-only";
import { Type } from "@google/genai";
import { getGeminiClient } from "./client";
import { buildAdvisorPrompt, parseAdvisorResponse } from "@/lib/recommendations/advisor-prompt";
import type { AdvisorInput, AdvisorOutput } from "@/lib/recommendations/types";

export const ADVISOR_MODEL = "gemini-2.5-flash";

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          article_id: { type: Type.STRING },
          quantity: { type: Type.INTEGER },
          priority: { type: Type.STRING, enum: ["urgente", "conviene", "puede_esperar"] },
          reason: { type: Type.STRING },
        },
        required: ["article_id", "quantity", "priority", "reason"],
      },
    },
    missing: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          description: { type: Type.STRING },
          jobs_count: { type: Type.INTEGER },
          reason: { type: Type.STRING },
        },
        required: ["description", "jobs_count", "reason"],
      },
    },
  },
  required: ["summary", "items", "missing"],
};

export async function advisePurchases(input: AdvisorInput): Promise<AdvisorOutput> {
  const client = getGeminiClient();
  const response = await client.models.generateContent({
    model: ADVISOR_MODEL,
    contents: [{ role: "user", parts: [{ text: buildAdvisorPrompt(input) }] }],
    config: {
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
    },
  });
  return parseAdvisorResponse(response.text ?? "{}");
}
