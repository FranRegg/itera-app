import { describe, expect, it } from "vitest";
import { parseTrabajosSheet } from "./parse-trabajos-sheet";

const fecha = new Date("2025-07-03T12:00:00Z");

describe("parseTrabajosSheet", () => {
  it("una cotización de dólar en 0 se toma como vacía", () => {
    const [row] = parseTrabajosSheet([
      [fecha, "Venta de Iphone 13 pro", "", "Rosario", 0, 0, 653625, 68475, 722100],
    ]);
    expect(row.dolarCompra).toBeNull();
    expect(row.dolarVenta).toBeNull();
  });

  it("mantiene las cotizaciones distintas de 0", () => {
    const [row] = parseTrabajosSheet([
      [fecha, "Venta de MacBook Air", "", "Baradero", 1320, 1320, 1650000, 92400, 1742400],
    ]);
    expect(row.dolarCompra).toBe(1320);
    expect(row.dolarVenta).toBe(1320);
  });

  it("una fecha inválida queda vacía (no se reemplaza por hoy) y el hash es estable", () => {
    const fila = ["23/20/2026", "Cambio bateria iphone 14 Pro", "", "Rosario", "", "", 0, 0, 0];
    const [a] = parseTrabajosSheet([fila]);
    const [b] = parseTrabajosSheet([fila]);
    expect(a.jobDate).toBeNull();
    expect(a.importHash).toBe(b.importHash);
  });

  it("lee fechas escritas como texto dd/mm/aaaa", () => {
    const [row] = parseTrabajosSheet([["20/11/2026", "Cambio bateria", "", "", "", "", 0, 0, 0]]);
    expect(row.jobDate).toBe("2026-11-20");
  });

  it("asigna un import_hash distinto a dos trabajos idénticos", () => {
    const fila = [fecha, "Limpieza notebook", "", "Baradero", "", "", 0, 35000, 35000];
    const [a, b] = parseTrabajosSheet([fila, fila]);
    expect(a.importHash).toMatch(/^job:/);
    expect(a.importHash).not.toBe(b.importHash);
  });

  it("insumos y mano de obra en 0 siguen siendo 0 (son montos reales)", () => {
    const [row] = parseTrabajosSheet([[fecha, "Cargador 20W", "", "Victoria", "", "", 0, 0, 0]]);
    expect(row.insumos).toBe(0);
    expect(row.manoDeObra).toBe(0);
    expect(row.total).toBe(0);
  });
});
