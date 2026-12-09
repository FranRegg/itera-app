import { describe, expect, it } from "vitest";
import { daysSince, groupVariations, type WebVariation } from "./group";

const v = (id: number, price: number | null, date: string, attrs: Record<string, string>): WebVariation => ({
  id,
  price,
  dateModified: date,
  attrs,
});

describe("groupVariations", () => {
  // iPhone 17 Pro Max real (2026-12-03)
  const pm = groupVariations({ id: 1001, name: "iphone 17 Pro Max", family: "iphone" }, [
    v(1, 1660, "2026-05-27T10:00:00", { Almacenamiento: "512GB", Color: "Silver" }),
    v(2, 1660, "2026-05-27T10:00:00", { Almacenamiento: "512GB", Color: "Azul" }),
    v(3, 1650, "2026-05-21T10:00:00", { Almacenamiento: "512GB", Color: "Naranja" }),
    v(4, 1400, "2026-06-25T10:00:00", { Almacenamiento: "256GB", Color: "Silver" }),
    v(5, 1400, "2026-06-25T10:00:00", { Almacenamiento: "256GB", Color: "Azul" }),
    v(6, 1390, "2026-06-25T10:00:00", { Almacenamiento: "256GB", Color: "Naranja" }),
  ]);

  it("una fila por almacenamiento, ordenadas de menor a mayor", () => {
    expect(pm.map((r) => r.label)).toEqual(["256GB", "512GB"]);
    expect(pm[0].config).toEqual({ family: "iphone", model: "17 pro max", storageGb: 256, screen: null, ramGb: null });
  });
  it("si los colores tienen precios distintos, varía y no hay precio único", () => {
    expect(pm[1]).toMatchObject({ varies: true, price: null });
    expect(pm[1].colors).toHaveLength(3);
    expect(pm[1].colors.find((c) => c.color === "Naranja")).toEqual({ variationId: 3, color: "Naranja", price: 1650, inStock: true });
  });
  it("la última modificación es la más reciente del grupo", () => {
    expect(pm[1].lastModified).toBe("2026-05-27T10:00:00");
  });

  it("iPad: pantalla del atributo Display, misma configuración y precio", () => {
    const rows = groupVariations({ id: 1210, name: "iPad Air M4", family: "ipad" }, [
      v(1, 780, "2026-04-27T10:00:00", { Almacenamiento: "128GB", Color: "Blue", Display: '11"' }),
      v(2, 780, "2026-04-27T10:00:00", { Almacenamiento: "128GB", Color: "Morado", Display: '11"' }),
      v(3, 1040, "2026-04-27T10:00:00", { Almacenamiento: "128GB", Color: "Blue", Display: '13"' }),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ label: '128GB · 11"', price: 780, varies: false });
    expect(rows[0].config).toMatchObject({ model: "air m4", screen: "11" });
    expect(rows[1].config.screen).toBe("13");
  });

  it("MacBook: RAM del atributo", () => {
    const rows = groupVariations({ id: 1227, name: "MacBook Pro M5", family: "macbook" }, [
      v(1, 2100, "2026-11-01T10:00:00", { Almacenamiento: "512GB", Color: "Silver", RAM: "16" }),
      v(2, 2500, "2026-11-01T10:00:00", { Almacenamiento: "1TB", Color: "Silver", RAM: "24" }),
    ]);
    expect(rows.map((r) => r.label)).toEqual(["512GB · 16GB RAM", "1TB · 24GB RAM"]);
    expect(rows[1].config).toMatchObject({ storageGb: 1024, ramGb: 24 });
  });

  it("ignora variantes sin almacenamiento o no nuevas", () => {
    const rows = groupVariations({ id: 9, name: "iPhone 15", family: "iphone" }, [
      v(1, 700, "2026-11-01T10:00:00", { Color: "Negro" }),
      v(2, 650, "2026-11-01T10:00:00", { Almacenamiento: "128GB", Color: "Negro", Condición: "Usado" }),
      v(3, 800, "2026-11-01T10:00:00", { Almacenamiento: "128GB", Color: "Negro", Condición: "Nuevo" }),
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].price).toBe(800);
  });
});

describe("daysSince", () => {
  it("días enteros", () => {
    expect(daysSince("2026-11-26T10:00:00", new Date("2026-12-03T12:00:00"))).toBe(7);
    expect(daysSince("2026-12-03T08:00:00", new Date("2026-12-03T12:00:00"))).toBe(0);
  });
});
