import type { Currency, JobStatus } from "@/lib/supabase/types";
import { isJobStatus } from "./job-status";
import { computeJobTotals } from "./job-totals";
import {
  paymentsTotalArs,
  validatePayments,
  type JobPaymentInput,
  type PaymentAccount,
} from "./job-payments";

export type JobPartInput = {
  articleId: string;
  quantity: number;
  unitCost: number | null;
  unitCostCurrency: Currency;
};

export type JobCostInput = { description: string; amount: number | null; currency: Currency };

/** Lo que manda el formulario de "Nuevo trabajo". */
export type JobFormInput = {
  jobDate: string;
  description: string;
  clientName: string;
  city: string;
  notes: string;
  dolarCompra: number | null;
  dolarVenta: number | null;
  manualLabor: number | null;
  parts: JobPartInput[];
  costs: JobCostInput[];
  payments: JobPaymentInput[];
  status: JobStatus;
  agreedPrice: number | null;
  agreedPriceCurrency: Currency;
};

/** Argumentos de fn_create_job (claves = columnas de la base). */
export type JobPayload = {
  job: {
    job_date: string;
    description: string;
    client_name: string | null;
    city: string | null;
    notes: string | null;
    dolar_compra_rate: number | null;
    dolar_venta_rate: number | null;
    total_charged: number;
    labor_price: number;
    historical_materials_cost: number;
    status: JobStatus;
    agreed_price: number | null;
    agreed_price_currency: Currency;
    labor_is_manual: boolean;
  };
  parts: {
    article_id: string;
    quantity: number;
    unit_cost: number | null;
    unit_cost_currency: Currency;
    unit_cost_usd: number | null;
  }[];
  costs: { description: string; amount: number; currency: Currency }[];
  payments: { account_id: string; amount: number; exchange_rate: number; usd_rate: number | null }[];
};

export type JobValidation = { ok: true; payload: JobPayload } | { ok: false; errors: string[] };

function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function isNonNegative(n: number | null): n is number {
  return n !== null && Number.isFinite(n) && n >= 0;
}

/** Una cotización en 0 (o vacía) es "sin cotización". */
function rateOrNull(rate: number | null): number | null {
  return rate === 0 ? null : rate;
}

function unitCostUsd(part: JobPartInput, dolarVenta: number | null): number | null {
  if (part.unitCost === null) return null;
  if (part.unitCostCurrency === "USD") return part.unitCost;
  if (!dolarVenta || dolarVenta <= 0) return null;
  return Math.round((part.unitCost / dolarVenta) * 10000) / 10000;
}

/**
 * Valida el formulario y arma el payload de fn_create_job. Se usa en el
 * cliente (mensajes inmediatos) y otra vez en la server action. El total
 * cobrado sale de los cobros; `accounts` da la moneda de cada cuenta.
 */
export function validateJobInput(
  input: JobFormInput,
  accounts: PaymentAccount[],
  options?: { fixedTotal?: number }
): JobValidation {
  input = { ...input, dolarCompra: rateOrNull(input.dolarCompra), dolarVenta: rateOrNull(input.dolarVenta) };
  const fixedTotal = options?.fixedTotal;
  const errors: string[] = [];

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.jobDate)) errors.push("La fecha es obligatoria.");
  const description = input.description.trim();
  if (!description) errors.push("Describí el trabajo.");
  if (!isJobStatus(input.status)) errors.push("Elegí el estado del trabajo.");
  if (input.agreedPrice !== null && !isNonNegative(input.agreedPrice)) {
    errors.push("El precio acordado no puede ser negativo.");
  }
  const agreedPriceCurrency: Currency = input.agreedPriceCurrency === "USD" ? "USD" : "ARS";
  if (input.agreedPrice !== null && agreedPriceCurrency === "USD" && input.dolarVenta === null) {
    errors.push("Cargá el dólar venta para el precio en USD.");
  }

  for (const rate of [input.dolarCompra, input.dolarVenta]) {
    if (rate !== null && !(Number.isFinite(rate) && rate > 0)) {
      errors.push("La cotización del dólar tiene que ser mayor a 0.");
      break;
    }
  }
  if (input.manualLabor !== null && !Number.isFinite(input.manualLabor)) {
    errors.push("La mano de obra no es un número válido.");
  }

  input.parts.forEach((part, i) => {
    const n = i + 1;
    if (!part.articleId) errors.push(`Repuesto ${n}: elegí un artículo.`);
    if (!(Number.isFinite(part.quantity) && part.quantity > 0)) {
      errors.push(`Repuesto ${n}: la cantidad tiene que ser mayor a 0.`);
    }
    if (part.unitCost !== null && !isNonNegative(part.unitCost)) {
      errors.push(`Repuesto ${n}: el costo no puede ser negativo.`);
    }
  });

  input.costs.forEach((cost, i) => {
    const n = i + 1;
    if (!cost.description.trim()) errors.push(`Costo externo ${n}: falta el concepto.`);
    if (!isNonNegative(cost.amount)) errors.push(`Costo externo ${n}: cargá el monto.`);
  });

  const agreedInUsd = input.agreedPrice !== null && agreedPriceCurrency === "USD";
  const currencyOf = (id: string) => accounts.find((a) => a.id === id)?.currency;
  /** Blue venta de un cobro en pesos de un trabajo en USD (por defecto, el dólar venta del trabajo). */
  const usdRateOf = (payment: JobPaymentInput): number | null =>
    agreedInUsd && currencyOf(payment.accountId) === "ARS"
      ? rateOrNull(payment.usdRate ?? null) ?? input.dolarVenta
      : null;
  if (fixedTotal === undefined) {
    errors.push(...validatePayments(input.payments, accounts));
    input.payments.forEach((payment, i) => {
      const needs = agreedInUsd && currencyOf(payment.accountId) === "ARS";
      const rate = usdRateOf(payment);
      if (needs && !(rate !== null && rate > 0)) errors.push(`Cobro ${i + 1}: cargá el dólar blue venta para pasarlo a USD.`);
    });
  }

  const total = fixedTotal ?? paymentsTotalArs(input.payments, accounts);
  const totals = computeJobTotals({
    parts: input.parts,
    costs: input.costs,
    dolarVenta: input.dolarVenta,
    total,
    manualLabor: input.manualLabor,
  });
  if (totals.faltaDolar) errors.push("Cargá el dólar venta para convertir los costos en USD.");

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    payload: {
      job: {
        job_date: input.jobDate,
        description,
        client_name: textOrNull(input.clientName),
        city: textOrNull(input.city),
        notes: textOrNull(input.notes),
        dolar_compra_rate: input.dolarCompra,
        dolar_venta_rate: input.dolarVenta,
        total_charged: total,
        labor_price: totals.manoDeObra,
        historical_materials_cost: totals.insumos,
        status: input.status,
        agreed_price: input.agreedPrice,
        agreed_price_currency: agreedPriceCurrency,
        labor_is_manual: input.manualLabor !== null,
      },
      parts: input.parts.map((part) => ({
        article_id: part.articleId,
        quantity: part.quantity,
        unit_cost: part.unitCost,
        unit_cost_currency: part.unitCostCurrency,
        unit_cost_usd: unitCostUsd(part, input.dolarVenta),
      })),
      costs: input.costs.map((cost) => ({
        description: cost.description.trim(),
        amount: cost.amount as number,
        currency: cost.currency === "USD" ? "USD" : "ARS",
      })),
      payments:
        fixedTotal !== undefined
          ? []
          : input.payments.map((payment) => {
              const isUsd = currencyOf(payment.accountId) === "USD";
              return {
                account_id: payment.accountId,
                amount: payment.amount as number,
                exchange_rate: isUsd ? (payment.rate as number) : 1,
                usd_rate: usdRateOf(payment),
              };
            }),
    },
  };
}
