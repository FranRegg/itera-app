import { describe, expect, it } from "vitest";
import { monthRange, todayInArgentina } from "./dates";

describe("monthRange", () => {
  it("devuelve del primer día del mes al primero del siguiente", () => {
    expect(monthRange("2026-11")).toEqual({ from: "2026-11-01", to: "2026-12-01" });
  });

  it("diciembre pasa al año siguiente", () => {
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2027-01-01" });
  });

  it("un mes inválido da null", () => {
    expect(monthRange("2026-13")).toBeNull();
    expect(monthRange("cualquier cosa")).toBeNull();
  });
});

describe("todayInArgentina", () => {
  it("tiene formato AAAA-MM-DD", () => {
    expect(todayInArgentina()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
