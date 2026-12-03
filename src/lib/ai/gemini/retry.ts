/** ¿Error pasajero de Gemini (demanda alta / servicio caído un momento)? */
export function isTransientGeminiError(err: unknown): boolean {
  return /\b(500|502|503|504)\b|UNAVAILABLE|overloaded|high demand/i.test(
    err instanceof Error ? err.message : String(err),
  );
}

/** Reintenta errores pasajeros (hasta `attempts` intentos, con espera creciente). */
export async function withRetry<T>(fn: () => Promise<T>, attempts = 3, baseMs = 1500): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= attempts || !isTransientGeminiError(err)) throw err;
      await new Promise((r) => setTimeout(r, baseMs * i));
    }
  }
}
