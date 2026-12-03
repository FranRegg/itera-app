import { describe, expect, it } from "vitest";
import { stockLevel } from "./stock-level";

describe("stockLevel", () => {
  it("ok cuando hay más que el mínimo", () => {
    expect(stockLevel(5, 2)).toBe("ok");
    expect(stockLevel(1, 0)).toBe("ok");
  });
  it("justo cuando está en el mínimo (y hay algo)", () => {
    expect(stockLevel(2, 2)).toBe("warn");
  });
  it("bajo cuando está debajo del mínimo", () => {
    expect(stockLevel(1, 2)).toBe("low");
  });
  it("bajo cuando no hay stock, aunque el mínimo sea 0", () => {
    expect(stockLevel(0, 0)).toBe("low");
  });
});
