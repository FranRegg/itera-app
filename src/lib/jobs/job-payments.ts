import type { Currency } from "@/lib/supabase/types";

/** Un cobro del formulario. `rate` solo se usa si la cuenta es en dólares. */
export type JobPaymentInput = { accountId: string; amount: number | null; rate: number | null };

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
