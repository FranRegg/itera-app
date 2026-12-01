import { describe, expect, it } from "vitest";
import { parseStockSheet } from "./parse-stock-sheet";

const fecha = new Date("2025-05-03T12:00:00Z");

describe("parseStockSheet", () => {
  it("asigna un import_hash de Stock a cada fila", () => {
    const [row] = parseStockSheet([[fecha, "Mouse Logitech", "", 1, 15000, 25000]]);
    expect(row.importHash).toMatch(/^stock:/);
  });

  it("dos compras idénticas tienen import_hash distinto", () => {
    const fila = [fecha, "Mouse Logitech", "", 1, 15000, 25000];
    const [a, b] = parseStockSheet([fila, fila]);
    expect(a.importHash).not.toBe(b.importHash);
  });

  it("el import_hash no depende de las observaciones (se pueden corregir en el Excel)", () => {
    const [a] = parseStockSheet([[fecha, "Mouse Logitech", "", 1, 15000, 25000]]);
    const [b] = parseStockSheet([[fecha, "Mouse Logitech", "Vendido", 1, 15000, 25000]]);
    expect(a.importHash).toBe(b.importHash);
  });
});
