import "server-only";
import { GoogleGenAI } from "@google/genai";

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("Falta GEMINI_API_KEY en las variables de entorno");
  // La API v1 (default del SDK) no soporta responseSchema/JSON mode — hace
  // falta v1beta para la extracción estructurada que usamos acá.
  return new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
}
