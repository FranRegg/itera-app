import { describe, expect, it } from "vitest";
import {
  isJobStatus,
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

describe("summarizeOpenJobs", () => {
  it("cuenta los trabajos en curso y suma lo que falta cobrar", () => {
    expect(
      summarizeOpenJobs([
        { status: "in_progress", agreed_price: 50000, total_charged: 10000 },
        { status: "in_progress", agreed_price: null, total_charged: 0 },
        { status: "ready", agreed_price: 30000, total_charged: 30000 },
        { status: "delivered", agreed_price: 90000, total_charged: 0 },
      ])
    ).toEqual({ inProgress: 2, ready: 1, pendingArs: 40000 });
  });
});
