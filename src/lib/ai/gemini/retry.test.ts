import { describe, expect, it, vi } from "vitest";
import { isTransientGeminiError, withRetry } from "./retry";

describe("withRetry", () => {
  it("reintenta errores 503 y devuelve el resultado", async () => {
    const fn = vi.fn().mockRejectedValueOnce(new Error('{"code":503,"status":"UNAVAILABLE"}')).mockResolvedValue("ok");
    await expect(withRetry(fn, 3, 1)).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
  });
  it("no reintenta errores que no son pasajeros (ej. 429 de cuota)", async () => {
    const fn = vi.fn().mockRejectedValue(new Error('{"code":429,"status":"RESOURCE_EXHAUSTED"}'));
    await expect(withRetry(fn, 3, 1)).rejects.toThrow(/429/);
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("se rinde después de los intentos", async () => {
    const fn = vi.fn().mockRejectedValue(new Error("503 high demand"));
    await expect(withRetry(fn, 3, 1)).rejects.toThrow();
    expect(fn).toHaveBeenCalledTimes(3);
  });
  it("detecta errores pasajeros", () => {
    expect(isTransientGeminiError(new Error("This model is currently experiencing high demand"))).toBe(true);
    expect(isTransientGeminiError(new Error("API key not valid"))).toBe(false);
  });
});
