import { describe, expect, it } from "vitest";
import { parseExtractionResponse } from "./extraction-schema";

describe("parseExtractionResponse", () => {
  it("parsea una respuesta válida con varios ítems", () => {
    const json = JSON.stringify({
      invoice_date: "2026-11-20",
      currency: "ARS",
      supplier_name: "Distribuidora XYZ",
      items: [
        { description: "Batería autoprogramable iPhone 12", quantity: 5, unit_price: 8000 },
        { description: "Pantalla iPhone 13", quantity: 2, unit_price: 25000 },
      ],
    });

    const result = parseExtractionResponse(json);

    expect(result).toEqual({
      invoice_date: "2026-11-20",
      currency: "ARS",
      supplier_name: "Distribuidora XYZ",
      items: [
        { description: "Batería autoprogramable iPhone 12", quantity: 5, unit_price: 8000 },
        { description: "Pantalla iPhone 13", quantity: 2, unit_price: 25000 },
      ],
    });
  });

  it("acepta supplier_name ausente como null", () => {
    const json = JSON.stringify({
      invoice_date: "2026-11-20",
      currency: "USD",
      items: [{ description: "Cable USB-C", quantity: 1, unit_price: 3 }],
    });

    const result = parseExtractionResponse(json);
    expect(result.supplier_name).toBeNull();
  });

  it("tira error si falta invoice_date", () => {
    const json = JSON.stringify({ currency: "ARS", items: [] });
    expect(() => parseExtractionResponse(json)).toThrow();
  });

  it("tira error si currency no es ARS ni USD", () => {
    const json = JSON.stringify({ invoice_date: "2026-11-20", currency: "EUR", items: [] });
    expect(() => parseExtractionResponse(json)).toThrow();
  });

  it("tira error si el JSON está mal formado", () => {
    expect(() => parseExtractionResponse("esto no es json")).toThrow();
  });
});
