import { describe, expect, it } from "vitest";
import {
  buildBalanceAdjustment,
  buildDollarTrade,
  buildMovement,
  buildTransfer,
  periodTotals,
} from "./movements";

const efectivo = { id: "efectivo", currency: "ARS" as const };
const pp = { id: "pp", currency: "ARS" as const };
const usd = { id: "usd", currency: "USD" as const };

describe("buildMovement", () => {
  it("arma un egreso en la moneda de la cuenta", () => {
    const result = buildMovement({
      account: efectivo,
      direction: "out",
      amount: 15000,
      category: "publicidad",
      date: "2026-12-02",
      description: " Instagram ",
    });
    expect(result).toEqual({
      ok: true,
      rows: [
        {
          account_id: "efectivo",
          direction: "out",
          amount: 15000,
          currency: "ARS",
          exchange_rate: 1,
          category: "publicidad",
          description: "Instagram",
          transfer_group_id: null,
          tx_date: "2026-12-02",
        },
      ],
    });
  });

  it("valida cuenta, monto, categoría del tipo y fecha", () => {
    const result = buildMovement({
      account: undefined,
      direction: "in",
      amount: 0,
      category: "retiro",
      date: "",
      description: "",
    });
    expect(result).toEqual({
      ok: false,
      errors: [
        "Elegí una cuenta.",
        "El monto tiene que ser mayor a 0.",
        "Elegí una categoría.",
        "La fecha es obligatoria.",
      ],
    });
  });
});

describe("buildTransfer", () => {
  it("arma salida y entrada con el mismo grupo", () => {
    const result = buildTransfer({
      from: efectivo,
      to: pp,
      amount: 20000,
      date: "2026-12-02",
      description: "",
      groupId: "g1",
    });
    expect(result.ok && result.rows).toEqual([
      {
        account_id: "efectivo",
        direction: "out",
        amount: 20000,
        currency: "ARS",
        exchange_rate: 1,
        category: null,
        description: "Transferencia",
        transfer_group_id: "g1",
        tx_date: "2026-12-02",
      },
      {
        account_id: "pp",
        direction: "in",
        amount: 20000,
        currency: "ARS",
        exchange_rate: 1,
        category: null,
        description: "Transferencia",
        transfer_group_id: "g1",
        tx_date: "2026-12-02",
      },
    ]);
  });

  it("rechaza la misma cuenta", () => {
    const result = buildTransfer({ from: pp, to: pp, amount: 1, date: "2026-12-02", description: "", groupId: "g" });
    expect(result).toEqual({ ok: false, errors: ["Elegí dos cuentas distintas."] });
  });

  it("rechaza monedas distintas", () => {
    const result = buildTransfer({ from: pp, to: usd, amount: 1, date: "2026-12-02", description: "", groupId: "g" });
    expect(result).toEqual({
      ok: false,
      errors: [
        "Las dos cuentas tienen que ser de la misma moneda. Para pasar de pesos a dólares usá Comprar / vender dólares.",
      ],
    });
  });
});

describe("buildDollarTrade", () => {
  it("comprar: salen pesos y entran dólares, con la cotización", () => {
    const result = buildDollarTrade({
      side: "buy",
      pesosAccount: efectivo,
      dollarsAccount: usd,
      usd: 100,
      ars: 125000,
      date: "2026-12-02",
      description: "",
      groupId: "g2",
    });
    expect(result.ok && result.rows.map((r) => [r.account_id, r.direction, r.amount, r.exchange_rate])).toEqual([
      ["efectivo", "out", 125000, 1250],
      ["usd", "in", 100, 1250],
    ]);
    expect(result.ok && result.rows[0].description).toBe("Compra de dólares");
  });

  it("vender: salen dólares y entran pesos", () => {
    const result = buildDollarTrade({
      side: "sell",
      pesosAccount: pp,
      dollarsAccount: usd,
      usd: 50,
      ars: 60000,
      date: "2026-12-02",
      description: "",
      groupId: "g3",
    });
    expect(result.ok && result.rows.map((r) => [r.account_id, r.direction, r.amount])).toEqual([
      ["usd", "out", 50],
      ["pp", "in", 60000],
    ]);
  });

  it("exige una cuenta en pesos y una en dólares, y los dos montos", () => {
    const result = buildDollarTrade({
      side: "buy",
      pesosAccount: usd,
      dollarsAccount: pp,
      usd: null,
      ars: 0,
      date: "2026-12-02",
      description: "",
      groupId: "g",
    });
    expect(result).toEqual({
      ok: false,
      errors: ["Elegí la cuenta en pesos.", "Elegí la cuenta en dólares.", "Cargá los dólares.", "Cargá los pesos."],
    });
  });
});

describe("buildBalanceAdjustment", () => {
  it("si sobra plata, registra un ingreso por la diferencia", () => {
    const result = buildBalanceAdjustment({
      account: { ...efectivo, balance: 10000 },
      counted: 12500,
      date: "2026-12-02",
    });
    expect(result.ok && result.rows).toEqual([
      {
        account_id: "efectivo",
        direction: "in",
        amount: 2500,
        currency: "ARS",
        exchange_rate: 1,
        category: "ajuste",
        description: "Ajuste por conteo",
        transfer_group_id: null,
        tx_date: "2026-12-02",
      },
    ]);
  });

  it("si falta plata, registra un egreso", () => {
    const result = buildBalanceAdjustment({ account: { ...usd, balance: 300 }, counted: 280, date: "2026-12-02" });
    expect(result.ok && result.rows.map((r) => [r.direction, r.amount])).toEqual([["out", 20]]);
  });

  it("si coincide, no registra nada", () => {
    const result = buildBalanceAdjustment({ account: { ...pp, balance: 5000 }, counted: 5000, date: "2026-12-02" });
    expect(result).toEqual({ ok: true, rows: [] });
  });

  it("exige el saldo contado", () => {
    const result = buildBalanceAdjustment({ account: { ...pp, balance: 0 }, counted: null, date: "2026-12-02" });
    expect(result).toEqual({ ok: false, errors: ["Cargá el saldo contado."] });
  });
});

describe("periodTotals", () => {
  it("suma ingresos y egresos por moneda sin contar transferencias", () => {
    const totals = periodTotals([
      { direction: "in", amount: 50000, currency: "ARS", transfer_group_id: null },
      { direction: "out", amount: 8000, currency: "ARS", transfer_group_id: null },
      { direction: "in", amount: 100, currency: "USD", transfer_group_id: null },
      { direction: "out", amount: 20000, currency: "ARS", transfer_group_id: "g" },
      { direction: "in", amount: 20000, currency: "ARS", transfer_group_id: "g" },
    ]);
    expect(totals).toEqual({ ARS: { in: 50000, out: 8000 }, USD: { in: 100, out: 0 } });
  });
});
