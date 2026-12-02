import { describe, expect, it } from "vitest";
import { parseListResponse, parseProductResponse } from "./ai-response";

const PAGE = "https://www.uniontools.com.ar/productos?q=bateria";

describe("parseProductResponse", () => {
  it("devuelve la lectura con la URL de la página", () => {
    expect(
      parseProductResponse(
        JSON.stringify({ found: true, name: " Batería iPhone 13 ", price: 31600, currency: "ars" }),
        PAGE
      )
    ).toEqual({ url: PAGE, name: "Batería iPhone 13", price: 31600, currency: "ARS" });
  });

  it("sin precio encontrado devuelve null", () => {
    expect(parseProductResponse(JSON.stringify({ found: false }), PAGE)).toBeNull();
    expect(
      parseProductResponse(JSON.stringify({ found: true, name: "X", price: 0, currency: "ARS" }), PAGE)
    ).toBeNull();
  });
});

describe("parseListResponse", () => {
  it("resuelve URLs relativas y descarta repetidos, monedas raras y precios inválidos", () => {
    const result = parseListResponse(
      JSON.stringify({
        products: [
          { name: "Batería iPhone 13", price: 31600, currency: "ARS", url: "/producto/bat-13" },
          { name: "Batería iPhone 13 (repetida)", price: 31600, currency: "ARS", url: "/producto/bat-13" },
          { name: "Batería iPhone 12", price: 29000, currency: "EUR", url: "/producto/bat-12" },
          { name: "Batería iPhone 11", price: 0, currency: "ARS", url: "/producto/bat-11" },
          { name: "Pantalla iPhone 11", price: 25, currency: "USD", url: "https://otra.com/p/1" },
        ],
      }),
      PAGE
    );
    expect(result).toEqual([
      { url: "https://www.uniontools.com.ar/producto/bat-13", name: "Batería iPhone 13", price: 31600, currency: "ARS" },
      { url: "https://otra.com/p/1", name: "Pantalla iPhone 11", price: 25, currency: "USD" },
    ]);
  });
});
