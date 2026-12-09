import { describe, expect, it } from "vitest";
import { groupVariations, rowStock, simpleProductRow, type TechRow, type WebVariation } from "./group";

const v = (id: number, color: string, inStock?: boolean): WebVariation => ({
  id,
  price: 1400,
  dateModified: "2026-12-01T10:00:00",
  attrs: { Almacenamiento: "256GB", Color: color },
  ...(inStock === undefined ? {} : { inStock }),
});

describe("stock de las variantes", () => {
  it("cada color dice si hay stock (sin dato = hay)", () => {
    const [row] = groupVariations({ id: 1001, name: "iPhone 17 Pro Max", family: "iphone" }, [
      v(1, "Azul", false),
      v(2, "Naranja", true),
      v(3, "Silver"),
    ]);
    expect(row.colors.map((c) => [c.color, c.inStock])).toEqual([
      ["Azul", false],
      ["Naranja", true],
      ["Silver", true],
    ]);
  });

  it("producto simple: con o sin stock", () => {
    const p = { id: 990, name: "AirPods Pro 3", family: "airpods" as const };
    expect(simpleProductRow(p, 300, "2026-12-01").colors[0].inStock).toBe(true);
    expect(simpleProductRow(p, 300, "2026-12-01", false).colors[0].inStock).toBe(false);
  });
});

describe("rowStock", () => {
  const row = (stock: boolean[]): Pick<TechRow, "colors"> => ({
    colors: stock.map((inStock, i) => ({ variationId: i + 1, color: ["Azul", "Negro", "Plata"][i], price: 1, inStock })),
  });

  it("todos con stock", () => {
    expect(rowStock(row([true, true]))).toEqual({ status: "in", outColors: [] });
  });
  it("todos sin stock", () => {
    expect(rowStock(row([false, false]))).toEqual({ status: "out", outColors: ["Azul", "Negro"] });
  });
  it("algunos colores sin stock", () => {
    expect(rowStock(row([true, false, false]))).toEqual({ status: "partial", outColors: ["Negro", "Plata"] });
  });
});
