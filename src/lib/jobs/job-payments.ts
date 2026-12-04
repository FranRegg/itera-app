import type { Currency } from "@/lib/supabase/types";

/**
 * Un cobro del formulario. `rate` solo se usa si la cuenta es en dólares; `usdRate`
 * (blue venta del día) solo si la cuenta es en pesos y el precio acordado es en USD.
 */
export type JobPaymentInput = {
  accountId: string;
  amount: number | null;
  rate: number | null;
  usdRate?: number | null;
};

export type PaymentAccount = { id: string; currency: Currency };

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Cobro convertido a pesos; null si falta la cuenta, el monto o (en USD) la cotización. */
export function paymentArs(payment: JobPaymentInput, accounts: PaymentAccount[]): number | null {
  const account = accounts.find((a) => a.id === payment.accountId);
  if (!account || payment.amount === null || !Number.isFinite(payment.amount)) return null;
  if (account.currency === "ARS") return payment.amount;
  if (payment.rate === null || !(payment.rate > 0)) return null;
  return payment.amount * payment.rate;
}

/** Total cobrado en pesos = suma de los cobros convertidos. */
export function paymentsTotalArs(payments: JobPaymentInput[], accounts: PaymentAccount[]): number {
  return round2(payments.reduce((sum, p) => sum + (paymentArs(p, accounts) ?? 0), 0));
}

export function validatePayments(payments: JobPaymentInput[], accounts: PaymentAccount[]): string[] {
  const errors: string[] = [];
  payments.forEach((payment, i) => {
    const n = i + 1;
    const account = accounts.find((a) => a.id === payment.accountId);
    if (!account) errors.push(`Cobro ${n}: elegí una cuenta.`);
    if (!(payment.amount !== null && Number.isFinite(payment.amount) && payment.amount > 0)) {
      errors.push(`Cobro ${n}: el monto tiene que ser mayor a 0.`);
    }
    if (account?.currency === "USD" && !(payment.rate !== null && payment.rate > 0)) {
      errors.push(`Cobro ${n}: cargá la cotización del dólar.`);
    }
  });
  return errors;
}

/** Cobro agregado desde la ficha del trabajo. */
export type AddPaymentInput = JobPaymentInput & { date: string };

/** Argumentos de fn_add_job_payment (sin el id del trabajo). */
export type AddPaymentPayload = {
  account_id: string;
  amount: number;
  exchange_rate: number;
  usd_rate: number | null;
  tx_date: string;
};

export const USD_RATE_ERROR = "Cargá el dólar blue venta para pasarlo a USD.";

export function validateAddPayment(
  input: AddPaymentInput,
  accounts: PaymentAccount[],
  options?: { agreedInUsd?: boolean }
): { ok: true; payment: AddPaymentPayload } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const account = accounts.find((a) => a.id === input.accountId);
  if (!account) errors.push("Elegí una cuenta.");
  const amountOk = input.amount !== null && Number.isFinite(input.amount) && input.amount > 0;
  if (!amountOk) errors.push("El monto tiene que ser mayor a 0.");
  if (account?.currency === "USD" && !(input.rate !== null && input.rate > 0)) {
    errors.push("Cargá la cotización del dólar.");
  }
  const needsUsdRate = Boolean(options?.agreedInUsd) && account?.currency === "ARS";
  if (needsUsdRate && !(input.usdRate != null && input.usdRate > 0)) errors.push(USD_RATE_ERROR);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) errors.push("La fecha es obligatoria.");
  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    payment: {
      account_id: input.accountId,
      amount: input.amount as number,
      exchange_rate: account?.currency === "USD" ? (input.rate as number) : 1,
      usd_rate: needsUsdRate ? (input.usdRate as number) : null,
      tx_date: input.date,
    },
  };
}
