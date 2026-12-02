import { describe, expect, it } from "vitest";
import { isStale } from "./stale";

const now = Date.parse("2026-12-10T12:00:00Z");

describe("isStale", () => {
  it("sin recomendación hay que generar", () => {
    expect(isStale(null, now)).toBe(true);
  });

  it("con menos de 7 días no", () => {
    expect(isStale("2026-12-04T12:00:00Z", now)).toBe(false);
  });

  it("con más de 7 días sí", () => {
    expect(isStale("2026-12-03T11:00:00Z", now)).toBe(true);
  });
});
