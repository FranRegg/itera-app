import { describe, expect, it } from "vitest";
import {
  isJobStatus,
  jobPending,
  pendingInArs,
  jobStatusLabel,
  parseJobFilter,
  pendingBalance,
  summarizeOpenJobs,
} from "./job-status";

describe("estados", () => {
  it("etiquetas y validación", () => {
    expect(jobStatusLabel("in_progress")).toBe("En reparación");
    expect(jobStatusLabel("ready")).toBe("Listo para retirar");
    expect(jobStatusLabel("delivered")).toBe("Entregado");
    expect(isJobStatus("ready")).toBe(true);
    expect(isJobStatus("cancelled")).toBe(false);
    expect(isJobStatus(undefined)).toBe(false);
  });

  it("filtro de la lista", () => {
    expect(parseJobFilter("en-curso")).toBe("open");
    expect(parseJobFilter("entregados")).toBe("delivered");
    expect(parseJobFilter(undefined)).toBe("all");
    expect(parseJobFilter("cualquiera")).toBe("all");
  });
});

describe("pendingBalance", () => {
  it("sin precio acordado no hay saldo", () => {
    expect(pendingBalance(null, 5000)).toBeNull();
  });

  it("precio menos lo cobrado, nunca negativo", () => {
    expect(pendingBalance(50000, 20000)).toBe(30000);
    expect(pendingBalance(50000, 60000)).toBe(0);
    expect(pendingBalance(100.1, 0.05)).toBe(100.05);
  });
});

describe("jobPending", () => {
  const usdJob = {
    agreed_price: 250,
    agreed_price_currency: "USD" as const,
    total_charged: 0,
    dolar_venta_rate: 1665,
  };

  it("precio en pesos: precio menos lo cobrado, en pesos", () => {
    expect(
      jobPending({ ...usdJob, agreed_price: 80000, agreed_price_currency: "ARS", total_charged: 30000 }, [])
    ).toEqual({ amount: 50000, currency: "ARS" });
  });

  it("sin precio acordado no hay saldo", () => {
    expect(jobPending({ ...usdJob, agreed_price: null }, [])).toBeNull();
  });

  it("precio en USD: los cobros en dólares descuentan tal cual", () => {
    expect(jobPending(usdJob, [{ amount: 250, currency: "USD", usd_rate: null }])).toEqual({
      amount: 0,
      currency: "USD",
    });
  });

  it("precio en USD: un cobro en pesos se pasa con el blue venta del día del pago", () => {
    expect(jobPending(usdJob, [{ amount: 164500, currency: "ARS", usd_rate: 1645 }])).toEqual({
      amount: 150,
      currency: "USD",
    });
  });

  it("un cobro en pesos sin blue guardado usa el dólar venta del trabajo", () => {
    expect(jobPending(usdJob, [{ amount: 166500, currency: "ARS", usd_rate: null }])).toEqual({
      amount: 150,
      currency: "USD",
    });
  });

  it("sin ninguna cotización para un cobro en pesos no se puede calcular", () => {
    expect(
      jobPending({ ...usdJob, dolar_venta_rate: null }, [{ amount: 1000, currency: "ARS", usd_rate: null }])
    ).toBeNull();
  });

  it("nunca negativo", () => {
    expect(jobPending(usdJob, [{ amount: 300, currency: "USD", usd_rate: null }])).toEqual({
      amount: 0,
      currency: "USD",
    });
  });
});

describe("pendingInArs", () => {
  it("pesos tal cual; dólares al dólar venta; sin cotización no suma", () => {
    expect(pendingInArs({ amount: 5000, currency: "ARS" }, null)).toBe(5000);
    expect(pendingInArs({ amount: 10, currency: "USD" }, 1665)).toBe(16650);
    expect(pendingInArs({ amount: 10, currency: "USD" }, null)).toBe(0);
    expect(pendingInArs(null, 1665)).toBe(0);
  });
});

describe("summarizeOpenJobs", () => {
  it("cuenta los trabajos en curso y suma lo que falta cobrar", () => {
    expect(
      summarizeOpenJobs([
        { status: "in_progress", pendingArs: 40000 },
        { status: "in_progress", pendingArs: 0 },
        { status: "ready", pendingArs: 0 },
        { status: "delivered", pendingArs: 90000 },
      ])
    ).toEqual({ inProgress: 2, ready: 1, pendingArs: 40000 });
  });
});
