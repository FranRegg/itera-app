import type { Currency } from "@/lib/supabase/types";
import { isManualCategory, type Direction } from "./categories";

export type { Direction };

export type AccountRef = { id: string; currency: Currency };

/** Una fila lista para insertar en `transactions`. */
export type TransactionRow = {
  account_id: string;
  direction: Direction;
  amount: number;
  currency: Currency;
  exchange_rate: number;
  category: string | null;
  description: string | null;
  transfer_group_id: string | null;
  tx_date: string;
};

export type BuildResult = { ok: true; rows: TransactionRow[] } | { ok: false; errors: string[] };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function isPositive(n: number | null): n is number {
  return n !== null && Number.isFinite(n) && n > 0;
}

function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export function buildMovement(input: {
  account: AccountRef | undefined;
  direction: Direction;
  amount: number | null;
  category: string;
  date: string;
  description: string;
}): BuildResult {
  const { account, amount } = input;
  const errors: string[] = [];
  if (!account) errors.push("Elegí una cuenta.");
  if (!isPositive(amount)) errors.push("El monto tiene que ser mayor a 0.");
  if (!isManualCategory(input.category, input.direction)) errors.push("Elegí una categoría.");
  if (!ISO_DATE.test(input.date)) errors.push("La fecha es obligatoria.");
  if (errors.length > 0 || !account || !isPositive(amount)) return { ok: false, errors };

  return {
    ok: true,
    rows: [
      {
        account_id: account.id,
        direction: input.direction,
        amount,
        currency: account.currency,
        exchange_rate: 1,
        category: input.category,
        description: textOrNull(input.description),
        transfer_group_id: null,
        tx_date: input.date,
      },
    ],
  };
}

/** Entre dos cuentas distintas de la misma moneda: una salida y una entrada. */
export function buildTransfer(input: {
  from: AccountRef | undefined;
  to: AccountRef | undefined;
  amount: number | null;
  date: string;
  description: string;
  groupId: string;
}): BuildResult {
  const { from, to, amount } = input;
  const errors: string[] = [];
  if (!from || !to) errors.push("Elegí las dos cuentas.");
  else if (from.id === to.id) errors.push("Elegí dos cuentas distintas.");
  else if (from.currency !== to.currency) {
    errors.push(
      "Las dos cuentas tienen que ser de la misma moneda. Para pasar de pesos a dólares usá Comprar / vender dólares."
    );
  }
  if (!isPositive(amount)) errors.push("El monto tiene que ser mayor a 0.");
  if (!ISO_DATE.test(input.date)) errors.push("La fecha es obligatoria.");
  if (errors.length > 0 || !from || !to || !isPositive(amount)) return { ok: false, errors };

  const base = {
    amount,
    currency: from.currency,
    exchange_rate: 1,
    category: null,
    description: textOrNull(input.description) ?? "Transferencia",
    transfer_group_id: input.groupId,
    tx_date: input.date,
  };
  return {
    ok: true,
    rows: [
      { ...base, account_id: from.id, direction: "out" },
      { ...base, account_id: to.id, direction: "in" },
    ],
  };
}

/**
 * Comprar dólares: salen pesos de la cuenta en pesos y entran dólares.
 * Vender: al revés. Las dos filas guardan la cotización = pesos ÷ dólares.
 */
export function buildDollarTrade(input: {
  side: "buy" | "sell";
  pesosAccount: AccountRef | undefined;
  dollarsAccount: AccountRef | undefined;
  usd: number | null;
  ars: number | null;
  date: string;
  description: string;
  groupId: string;
}): BuildResult {
  const { pesosAccount, dollarsAccount, usd, ars } = input;
  const errors: string[] = [];
  if (!pesosAccount || pesosAccount.currency !== "ARS") errors.push("Elegí la cuenta en pesos.");
  if (!dollarsAccount || dollarsAccount.currency !== "USD") errors.push("Elegí la cuenta en dólares.");
  if (!isPositive(usd)) errors.push("Cargá los dólares.");
  if (!isPositive(ars)) errors.push("Cargá los pesos.");
  if (!ISO_DATE.test(input.date)) errors.push("La fecha es obligatoria.");
  if (errors.length > 0 || !pesosAccount || !dollarsAccount || !isPositive(usd) || !isPositive(ars)) {
    return { ok: false, errors };
  }

  const rate = Math.round((ars / usd) * 10000) / 10000;
  const description =
    textOrNull(input.description) ?? (input.side === "buy" ? "Compra de dólares" : "Venta de dólares");
  const common = { exchange_rate: rate, category: null, description, transfer_group_id: input.groupId, tx_date: input.date };
  const pesosRow = { ...common, account_id: pesosAccount.id, amount: ars, currency: "ARS" as const };
  const dollarsRow = { ...common, account_id: dollarsAccount.id, amount: usd, currency: "USD" as const };

  return {
    ok: true,
    rows:
      input.side === "buy"
        ? [
            { ...pesosRow, direction: "out" },
            { ...dollarsRow, direction: "in" },
          ]
        : [
            { ...dollarsRow, direction: "out" },
            { ...pesosRow, direction: "in" },
          ],
  };
}

/** Diferencia entre lo contado y el saldo del sistema; sin filas si coincide. */
export function buildBalanceAdjustment(input: {
  account: (AccountRef & { balance: number }) | undefined;
  counted: number | null;
  date: string;
}): BuildResult {
  const { account, counted } = input;
  const errors: string[] = [];
  if (!account) errors.push("Elegí una cuenta.");
  if (counted === null || !Number.isFinite(counted)) errors.push("Cargá el saldo contado.");
  if (!ISO_DATE.test(input.date)) errors.push("La fecha es obligatoria.");
  if (errors.length > 0 || !account || counted === null) return { ok: false, errors };

  const diff = round2(counted - account.balance);
  if (diff === 0) return { ok: true, rows: [] };

  return {
    ok: true,
    rows: [
      {
        account_id: account.id,
        direction: diff > 0 ? "in" : "out",
        amount: Math.abs(diff),
        currency: account.currency,
        exchange_rate: 1,
        category: "ajuste",
        description: "Ajuste por conteo",
        transfer_group_id: null,
        tx_date: input.date,
      },
    ],
  };
}

/** Ingresos y egresos del período por moneda. Transferencias y cambios de moneda no cuentan. */
export function periodTotals(
  rows: { direction: Direction; amount: number; currency: Currency; transfer_group_id: string | null }[]
): Record<Currency, { in: number; out: number }> {
  const totals: Record<Currency, { in: number; out: number }> = {
    ARS: { in: 0, out: 0 },
    USD: { in: 0, out: 0 },
  };
  for (const row of rows) {
    if (row.transfer_group_id) continue;
    totals[row.currency][row.direction] = round2(totals[row.currency][row.direction] + row.amount);
  }
  return totals;
}
