import { describe, expect, it } from "vitest";
import { parseExcelDate } from "./excel-date";

describe("parseExcelDate", () => {
  it("una celda de fecha de Excel se convierte a YYYY-MM-DD", () => {
    expect(parseExcelDate(new Date(Date.UTC(2025, 4, 3, 12)))).toBe("2025-05-03");
  });

  it("lee texto dd/mm/aaaa", () => {
    expect(parseExcelDate("20/11/2026")).toBe("2026-11-20");
    expect(parseExcelDate(" 3/5/2025 ")).toBe("2025-05-03");
  });

  it("una fecha imposible es null (no se reemplaza por hoy)", () => {
    expect(parseExcelDate("23/20/2026")).toBeNull();
    expect(parseExcelDate("31/02/2026")).toBeNull();
  });

  it("celdas vacías o con cualquier otra cosa son null", () => {
    expect(parseExcelDate("")).toBeNull();
    expect(parseExcelDate(null)).toBeNull();
    expect(parseExcelDate(undefined)).toBeNull();
    expect(parseExcelDate("pendiente")).toBeNull();
    expect(parseExcelDate(new Date("invalid"))).toBeNull();
  });
});
