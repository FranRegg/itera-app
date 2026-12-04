import { describe, expect, it } from "vitest";
import { paymentArs, paymentsTotalArs, validateAddPayment, validatePayments } from "./job-payments";

const accounts = [
  { id: "ars", currency: "ARS" as const },
  { id: "usd", currency: "USD" as const },
];

describe("paymentArs", () => {
  it("un cobro en pesos va tal cual", () => {
    expect(paymentArs({ accountId: "ars", amount: 30000, rate: null }, accounts)).toBe(30000);
  });

  it("un cobro en dólares se multiplica por su cotización", () => {
    expect(paymentArs({ accountId: "usd", amount: 20, rate: 1300 }, accounts)).toBe(26000);
  });

  it("sin cotización o sin cuenta no se puede calcular", () => {
    expect(paymentArs({ accountId: "usd", amount: 20, rate: null }, accounts)).toBeNull();
    expect(paymentArs({ accountId: "", amount: 20, rate: null }, accounts)).toBeNull();
  });
});

describe("paymentsTotalArs", () => {
  it("suma los cobros en pesos e ignora los incompletos", () => {
    expect(
      paymentsTotalArs(
        [
          { accountId: "ars", amount: 30000, rate: null },
          { accountId: "usd", amount: 20, rate: 1300 },
          { accountId: "usd", amount: 10, rate: null },
        ],
        accounts
      )
    ).toBe(56000);
  });

  it("sin cobros da 0", () => {
    expect(paymentsTotalArs([], accounts)).toBe(0);
  });
});

describe("validatePayments", () => {
  it("exige cuenta y monto", () => {
    expect(validatePayments([{ accountId: "", amount: 0, rate: null }], accounts)).toEqual([
      "Cobro 1: elegí una cuenta.",
      "Cobro 1: el monto tiene que ser mayor a 0.",
    ]);
  });

  it("exige cotización en los cobros en dólares", () => {
    expect(validatePayments([{ accountId: "usd", amount: 20, rate: null }], accounts)).toEqual([
      "Cobro 1: cargá la cotización del dólar.",
    ]);
  });

  it("cobros completos no tienen errores", () => {
    expect(
      validatePayments(
        [
          { accountId: "ars", amount: 1000, rate: null },
          { accountId: "usd", amount: 5, rate: 1200 },
        ],
        accounts
      )
    ).toEqual([]);
  });
});

describe("validateAddPayment", () => {
  const accts = [
    { id: "ars", currency: "ARS" as const },
    { id: "usd", currency: "USD" as const },
  ];

  it("cobro en pesos válido", () => {
    expect(
      validateAddPayment({ accountId: "ars", amount: 20000, rate: null, date: "2026-12-02" }, accts)
    ).toEqual({
      ok: true,
      payment: { account_id: "ars", amount: 20000, exchange_rate: 1, usd_rate: null, tx_date: "2026-12-02" },
    });
  });

  it("cobro en dólares usa la cotización", () => {
    const result = validateAddPayment({ accountId: "usd", amount: 20, rate: 1300, date: "2026-12-02" }, accts);
    expect(result.ok && result.payment.exchange_rate).toBe(1300);
  });

  it("errores: cuenta, monto, cotización y fecha", () => {
    expect(validateAddPayment({ accountId: "x", amount: 0, rate: null, date: "" }, accts)).toEqual({
      ok: false,
      errors: ["Elegí una cuenta.", "El monto tiene que ser mayor a 0.", "La fecha es obligatoria."],
    });
    expect(validateAddPayment({ accountId: "usd", amount: 10, rate: null, date: "2026-12-02" }, accts)).toEqual({
      ok: false,
      errors: ["Cargá la cotización del dólar."],
    });
  });

  it("trabajo con precio en USD: un cobro en pesos guarda el blue venta", () => {
    const result = validateAddPayment(
      { accountId: "ars", amount: 164500, rate: null, usdRate: 1645, date: "2026-12-04" },
      accts,
      { agreedInUsd: true }
    );
    expect(result.ok && result.payment.usd_rate).toBe(1645);
  });

  it("trabajo con precio en USD: un cobro en pesos sin blue venta da error", () => {
    expect(
      validateAddPayment({ accountId: "ars", amount: 1000, rate: null, date: "2026-12-04" }, accts, {
        agreedInUsd: true,
      })
    ).toEqual({ ok: false, errors: ["Cargá el dólar blue venta para pasarlo a USD."] });
  });

  it("trabajo en pesos o cobro en dólares: no guarda blue venta", () => {
    const ars = validateAddPayment(
      { accountId: "ars", amount: 1000, rate: null, usdRate: 1645, date: "2026-12-04" },
      accts
    );
    expect(ars.ok && ars.payment.usd_rate).toBeNull();
    const usd = validateAddPayment(
      { accountId: "usd", amount: 10, rate: 1645, usdRate: 1665, date: "2026-12-04" },
      accts,
      { agreedInUsd: true }
    );
    expect(usd.ok && usd.payment.usd_rate).toBeNull();
  });
});
