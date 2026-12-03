import { describe, expect, it } from "vitest";
import { parseInitialPurchase } from "./initial-purchase";

describe("parseInitialPurchase", () => {
  it("sin cantidad no hay compra inicial", () => {
    expect(parseInitialPurchase({ quantity: "", unitPrice: "", currency: "ARS" })).toBeNull();
    expect(parseInitialPurchase({ quantity: "0", unitPrice: "1000", currency: "ARS" })).toBeNull();
  });
  it("cantidad y precio: arma la compra", () => {
    expect(parseInitialPurchase({ quantity: "3", unitPrice: "20", currency: "USD" })).toEqual({
      quantity: 3,
      unit_price: 20,
      currency: "USD",
    });
  });
  it("acepta coma decimal en el precio", () => {
    expect(parseInitialPurchase({ quantity: "1", unitPrice: "2707,5", currency: "ARS" })?.unit_price).toBe(2707.5);
  });
  it("con cantidad pero sin precio: error (no se puede saber el costo)", () => {
    expect(() => parseInitialPurchase({ quantity: "2", unitPrice: "", currency: "ARS" })).toThrow(
      "Cargá el precio de compra",
    );
  });
  it("cantidad no entera o negativa: error", () => {
    expect(() => parseInitialPurchase({ quantity: "1.5", unitPrice: "10", currency: "ARS" })).toThrow();
    expect(() => parseInitialPurchase({ quantity: "-1", unitPrice: "10", currency: "ARS" })).toThrow();
  });
  it("moneda inválida: error", () => {
    expect(() => parseInitialPurchase({ quantity: "1", unitPrice: "10", currency: "EUR" })).toThrow();
  });
});
