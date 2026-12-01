import { describe, expect, it } from "vitest";
import { withImportHashes } from "./import-hash";

describe("withImportHashes", () => {
  it("es determinístico: las mismas claves dan los mismos hashes", () => {
    expect(withImportHashes("stock", ["a", "b"])).toEqual(withImportHashes("stock", ["a", "b"]));
  });

  it("claves distintas dan hashes distintos", () => {
    const [a, b] = withImportHashes("stock", ["2025-05-03|Mouse", "2025-05-03|Teclado"]);
    expect(a).not.toBe(b);
  });

  it("dos filas idénticas en el Excel tienen hashes distintos (no se pierde ninguna)", () => {
    const [first, second] = withImportHashes("stock", ["2025-05-03|Mouse", "2025-05-03|Mouse"]);
    expect(first).not.toBe(second);
  });

  it("la n-ésima repetición mantiene su hash aunque se agreguen otras filas antes", () => {
    const before = withImportHashes("stock", ["x", "x"]);
    const after = withImportHashes("stock", ["nueva", "x", "otra", "x"]);
    expect([after[1], after[3]]).toEqual(before);
  });

  it("el prefijo separa Stock de Trabajos y el hash es corto", () => {
    const [stock] = withImportHashes("stock", ["a"]);
    const [job] = withImportHashes("job", ["a"]);
    expect(stock.startsWith("stock:")).toBe(true);
    expect(job.startsWith("job:")).toBe(true);
    expect(stock.length).toBeLessThan(32);
  });
});
