import { describe, expect, it } from "vitest";
import { parsePrice } from "./parse-price";

describe("parsePrice", () => {
  it("un número de Excel (formato moneda) es un monto en ARS", () => {
    expect(parsePrice(31226)).toEqual({ amount: 31226, currency: "ARS" });
  });

  it("parsea texto en pesos con $ y separador de miles", () => {
    expect(parsePrice(" $31,226.00")).toEqual({ amount: 31226, currency: "ARS" });
  });

  it("prioriza el monto en USD cuando hay un equivalente en pesos entre paréntesis", () => {
    expect(parsePrice("60usd ($84.000)")).toEqual({ amount: 60, currency: "USD" });
  });

  it("parsea USD sin espacio ni paréntesis", () => {
    expect(parsePrice("585usd")).toEqual({ amount: 585, currency: "USD" });
  });

  it("parsea USD con equivalente en pesos sin espacio ni símbolo", () => {
    expect(parsePrice("400usd(596000)")).toEqual({ amount: 400, currency: "USD" });
  });

  it("devuelve null para un rango ambiguo", () => {
    expect(parsePrice("40-45usd")).toBeNull();
  });

  it("devuelve null para string vacío o solo espacios", () => {
    expect(parsePrice("")).toBeNull();
    expect(parsePrice("   ")).toBeNull();
  });

  it("es insensible a mayúsculas en USD", () => {
    expect(parsePrice("250USD")).toEqual({ amount: 250, currency: "USD" });
  });
});
