import { describe, expect, it } from "vitest";
import { validateJobInput, type JobFormInput } from "./job-input";

const accounts = [
  { id: "ars", currency: "ARS" as const },
  { id: "usd", currency: "USD" as const },
];

const base: JobFormInput = {
  jobDate: "2026-12-02",
  description: "Cambio de módulo iPhone 13",
  clientName: "",
  city: "",
  notes: "",
  dolarCompra: null,
  dolarVenta: null,
  manualLabor: null,
  parts: [],
  costs: [],
  payments: [{ accountId: "ars", amount: 50000, rate: null }],
  status: "in_progress",
  agreedPrice: null,
  agreedPriceCurrency: "ARS",
};

describe("validateJobInput", () => {
  it("un trabajo mínimo es válido y arma el payload", () => {
    const result = validateJobInput(base, accounts);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.job).toEqual({
      job_date: "2026-12-02",
      description: "Cambio de módulo iPhone 13",
      client_name: null,
      city: null,
      notes: null,
      dolar_compra_rate: null,
      dolar_venta_rate: null,
      total_charged: 50000,
      labor_price: 50000,
      historical_materials_cost: 0,
      status: "in_progress",
      agreed_price: null,
      agreed_price_currency: "ARS",
      labor_is_manual: false,
    });
    expect(result.payload.parts).toEqual([]);
    expect(result.payload.costs).toEqual([]);
    expect(result.payload.payments).toEqual([{ account_id: "ars", amount: 50000, exchange_rate: 1, usd_rate: null }]);
  });

  it("recorta los textos", () => {
    const result = validateJobInput(
      { ...base, description: "  Pantalla  ", clientName: " Ana ", city: " Rosario " },
      accounts
    );
    expect(result.ok && result.payload.job).toMatchObject({
      description: "Pantalla",
      client_name: "Ana",
      city: "Rosario",
    });
  });

  it("exige descripción y fecha", () => {
    const result = validateJobInput({ ...base, description: " ", jobDate: "" }, accounts);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual(["La fecha es obligatoria.", "Describí el trabajo."]);
  });

  it("sin cobros el total es 0", () => {
    const result = validateJobInput({ ...base, payments: [] }, accounts);
    expect(result.ok && result.payload.job.total_charged).toBe(0);
  });

  it("el total suma cobros en pesos y en dólares con su cotización", () => {
    const result = validateJobInput(
      {
        ...base,
        payments: [
          { accountId: "ars", amount: 30000, rate: null },
          { accountId: "usd", amount: 20, rate: 1300 },
        ],
      },
      accounts
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.job.total_charged).toBe(56000);
    expect(result.payload.payments).toEqual([
      { account_id: "ars", amount: 30000, exchange_rate: 1, usd_rate: null },
      { account_id: "usd", amount: 20, exchange_rate: 1300, usd_rate: null },
    ]);
  });

  it("rechaza cobros incompletos", () => {
    const result = validateJobInput({ ...base, payments: [{ accountId: "", amount: 0, rate: null }] }, accounts);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual([
      "Cobro 1: elegí una cuenta.",
      "Cobro 1: el monto tiene que ser mayor a 0.",
    ]);
  });

  it("rechaza repuestos sin artículo o con cantidad 0", () => {
    const result = validateJobInput(
      { ...base, parts: [{ articleId: "", quantity: 0, unitCost: 100, unitCostCurrency: "ARS" }] },
      accounts
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual([
      "Repuesto 1: elegí un artículo.",
      "Repuesto 1: la cantidad tiene que ser mayor a 0.",
    ]);
  });

  it("rechaza costos externos sin concepto o sin monto", () => {
    const result = validateJobInput({ ...base, costs: [{ description: " ", amount: null, currency: "ARS" }] }, accounts);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual([
      "Costo externo 1: falta el concepto.",
      "Costo externo 1: cargá el monto.",
    ]);
  });

  it("exige dólar venta si hay costos en USD", () => {
    const result = validateJobInput(
      { ...base, parts: [{ articleId: "a1", quantity: 1, unitCost: 20, unitCostCurrency: "USD" }] },
      accounts
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual(["Cargá el dólar venta para convertir los costos en USD."]);
  });

  it("calcula insumos, mano de obra y costo en USD de cada repuesto", () => {
    const result = validateJobInput(
      {
        ...base,
        dolarVenta: 1200,
        payments: [{ accountId: "ars", amount: 60000, rate: null }],
        parts: [
          { articleId: "a1", quantity: 1, unitCost: 20, unitCostCurrency: "USD" },
          { articleId: "a2", quantity: 2, unitCost: 6000, unitCostCurrency: "ARS" },
        ],
        costs: [{ description: " Tercerizado: placa ", amount: 10000, currency: "ARS" }],
      },
      accounts
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.job.historical_materials_cost).toBe(46000);
    expect(result.payload.job.labor_price).toBe(14000);
    expect(result.payload.parts).toEqual([
      { article_id: "a1", quantity: 1, unit_cost: 20, unit_cost_currency: "USD", unit_cost_usd: 20 },
      { article_id: "a2", quantity: 2, unit_cost: 6000, unit_cost_currency: "ARS", unit_cost_usd: 5 },
    ]);
    expect(result.payload.costs).toEqual([{ description: "Tercerizado: placa", amount: 10000, currency: "ARS" }]);
  });

  it("sin dólar venta, un repuesto en pesos queda sin costo en USD", () => {
    const result = validateJobInput(
      { ...base, parts: [{ articleId: "a2", quantity: 1, unitCost: 6000, unitCostCurrency: "ARS" }] },
      accounts
    );
    expect(result.ok && result.payload.parts[0].unit_cost_usd).toBeNull();
  });

  it("guarda estado, precio acordado y si la mano de obra es manual", () => {
    const result = validateJobInput(
      { ...base, status: "delivered", agreedPrice: 80000, manualLabor: 30000 },
      accounts
    );
    expect(result.ok && result.payload.job).toMatchObject({
      status: "delivered",
      agreed_price: 80000,
      labor_is_manual: true,
      labor_price: 30000,
    });
  });

  it("modo edición: total fijo, sin validar ni mandar cobros", () => {
    const result = validateJobInput(
      { ...base, payments: [{ accountId: "x", amount: null, rate: null }] },
      accounts,
      { fixedTotal: 70000 }
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.job.total_charged).toBe(70000);
    expect(result.payload.job.labor_price).toBe(70000);
    expect(result.payload.payments).toEqual([]);
  });

  it("rechaza estado inválido y precio acordado negativo", () => {
    const result = validateJobInput(
      { ...base, status: "cancelled" as never, agreedPrice: -1 },
      accounts
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual(["Elegí el estado del trabajo.", "El precio acordado no puede ser negativo."]);
  });

  it("un dólar en 0 cuenta como sin cotización", () => {
    const result = validateJobInput({ ...base, dolarCompra: 0, dolarVenta: 0 }, accounts);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.job.dolar_compra_rate).toBeNull();
    expect(result.payload.job.dolar_venta_rate).toBeNull();
  });

  it("sigue rechazando un dólar negativo", () => {
    const result = validateJobInput({ ...base, dolarCompra: -5 }, accounts);
    expect(result.ok).toBe(false);
  });

  it("precio acordado en USD con cobro en dólares a la cotización del trabajo", () => {
    const result = validateJobInput(
      {
        ...base,
        dolarCompra: 1400,
        dolarVenta: 1420,
        agreedPrice: 250,
        agreedPriceCurrency: "USD",
        payments: [{ accountId: "usd", amount: 250, rate: 1400 }],
        costs: [{ description: "Tercerizado: batería", amount: 43000, currency: "ARS" }],
      },
      accounts
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.job).toMatchObject({
      agreed_price: 250,
      agreed_price_currency: "USD",
      total_charged: 350000,
      labor_price: 307000,
    });
  });

  it("precio acordado en USD sin dólar venta pide la cotización", () => {
    const result = validateJobInput(
      { ...base, agreedPrice: 250, agreedPriceCurrency: "USD", payments: [] },
      accounts
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual(["Cargá el dólar venta para el precio en USD."]);
  });

  it("precio en USD: un cobro en pesos guarda el blue venta (por defecto el del trabajo)", () => {
    const result = validateJobInput(
      {
        ...base,
        dolarCompra: 1645,
        dolarVenta: 1665,
        agreedPrice: 250,
        agreedPriceCurrency: "USD",
        payments: [
          { accountId: "ars", amount: 166500, rate: null, usdRate: null },
          { accountId: "ars", amount: 16000, rate: null, usdRate: 1600 },
          { accountId: "usd", amount: 140, rate: 1645, usdRate: 999 },
        ],
      },
      accounts
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.payload.payments).toEqual([
      { account_id: "ars", amount: 166500, exchange_rate: 1, usd_rate: 1665 },
      { account_id: "ars", amount: 16000, exchange_rate: 1, usd_rate: 1600 },
      { account_id: "usd", amount: 140, exchange_rate: 1645, usd_rate: null },
    ]);
  });

  it("precio en USD: un cobro en pesos sin blue venta pide la cotización", () => {
    const result = validateJobInput(
      {
        ...base,
        dolarCompra: 1645,
        agreedPrice: 250,
        agreedPriceCurrency: "USD",
        payments: [{ accountId: "ars", amount: 1000, rate: null }],
      },
      accounts
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual([
      "Cargá el dólar venta para el precio en USD.",
      "Cobro 1: cargá el dólar blue venta para pasarlo a USD.",
    ]);
  });
});
