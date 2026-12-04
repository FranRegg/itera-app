import { describe, expect, it } from "vitest";
import { findBlueRate, previousDay } from "./blue-rate";

describe("previousDay", () => {
  it("resta un día, cruzando mes y año", () => {
    expect(previousDay("2026-12-03")).toBe("2026-12-02");
    expect(previousDay("2026-12-01")).toBe("2026-11-30");
    expect(previousDay("2026-01-01")).toBe("2025-12-31");
  });
});

describe("findBlueRate", () => {
  const today = "2026-12-04";

  it("hoy usa la cotización actual", async () => {
    const rate = await findBlueRate("2026-12-04", today, {
      current: async () => ({ compra: 1645, venta: 1665 }),
      historical: async () => {
        throw new Error("no debería consultarse");
      },
    });
    expect(rate).toEqual({ compra: 1645, venta: 1665, date: "2026-12-04" });
  });

  it("una fecha pasada usa la del histórico", async () => {
    const rate = await findBlueRate("2026-12-03", today, {
      current: async () => null,
      historical: async (d) => (d === "2026-12-03" ? { compra: 1640, venta: 1660 } : null),
    });
    expect(rate).toEqual({ compra: 1640, venta: 1660, date: "2026-12-03" });
  });

  it("si ese día no hay dato, usa el último día anterior que tenga", async () => {
    const rate = await findBlueRate("2026-11-30", today, {
      current: async () => null,
      historical: async (d) => (d === "2026-11-27" ? { compra: 1600, venta: 1620 } : null),
    });
    expect(rate).toEqual({ compra: 1600, venta: 1620, date: "2026-11-27" });
  });

  it("si hoy todavía no está la actual, prueba el histórico", async () => {
    const rate = await findBlueRate(today, today, {
      current: async () => null,
      historical: async (d) => (d === "2026-12-03" ? { compra: 1640, venta: 1660 } : null),
    });
    expect(rate).toEqual({ compra: 1640, venta: 1660, date: "2026-12-03" });
  });

  it("fecha inválida o sin datos devuelve null", async () => {
    const none = { current: async () => null, historical: async () => null };
    expect(await findBlueRate("", today, none)).toBeNull();
    expect(await findBlueRate("2026-12-03", today, none)).toBeNull();
  });
});
