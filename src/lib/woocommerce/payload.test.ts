import { describe, expect, it } from "vitest";
import { buildProductPayload } from "./payload";

describe("buildProductPayload", () => {
  it("arma el payload mínimo con solo nombre y precio", () => {
    const payload = buildProductPayload({
      name: "iPhone 12 128GB",
      sku: null,
      sale_price: 450000,
      description: null,
      wc_category_id: null,
      image_url: null,
    });

    expect(payload).toEqual({
      name: "iPhone 12 128GB",
      regular_price: "450000",
    });
  });

  it("incluye sku, descripción, categoría e imagen cuando están presentes", () => {
    const payload = buildProductPayload({
      name: "iPhone 12 128GB",
      sku: "IPH12-128",
      sale_price: 450000,
      description: "Usado premium, batería 92%",
      wc_category_id: 14,
      image_url: "https://example.supabase.co/storage/v1/object/public/product-images/foo.jpg",
    });

    expect(payload).toEqual({
      name: "iPhone 12 128GB",
      regular_price: "450000",
      sku: "IPH12-128",
      description: "Usado premium, batería 92%",
      categories: [{ id: 14 }],
      images: [{ src: "https://example.supabase.co/storage/v1/object/public/product-images/foo.jpg" }],
    });
  });

  it("redondea el precio a entero (la tienda no muestra decimales)", () => {
    const payload = buildProductPayload({
      name: "Cable USB-C",
      sku: null,
      sale_price: 9999.6,
      description: null,
      wc_category_id: null,
      image_url: null,
    });

    expect(payload.regular_price).toBe("10000");
  });
});

describe("buildProductPayload en modo update", () => {
  it("no manda el nombre para no pisar el de la web", () => {
    const payload = buildProductPayload(
      {
        name: "Cargador 20W Apple",
        sku: null,
        sale_price: 56000,
        description: null,
        wc_category_id: null,
        image_url: null,
      },
      "update",
    );
    expect(payload).toEqual({ regular_price: "56000" });
  });
});
