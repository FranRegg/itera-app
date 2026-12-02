import { describe, expect, it } from "vitest";
import { stockRowSkipReason } from "./stock-row-filter";

const base = { detail: "Cargador 20W Apple", quantity: 1, markedSold: false };

describe("stockRowSkipReason", () => {
  it("carga una fila normal", () => {
    expect(stockRowSkipReason(base)).toBeNull();
  });

  it("omite las filas sin detalle", () => {
    expect(stockRowSkipReason({ ...base, detail: "" })).toBe("empty");
  });

  it("omite las filas marcadas como ya vendidas", () => {
    expect(stockRowSkipReason({ ...base, markedSold: true })).toBe("sold");
  });

  it("omite las filas con cantidad 0", () => {
    expect(stockRowSkipReason({ ...base, quantity: 0 })).toBe("zero");
  });
});
