"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { deleteTransaction, insertTransactions, listAccounts } from "@/lib/services/finance";
import {
  buildBalanceAdjustment,
  buildDollarTrade,
  buildMovement,
  buildTransfer,
  type BuildResult,
  type Direction,
} from "@/lib/finance/movements";

export type FinanceActionResult = { errors: string[]; info?: string };

async function accountsById() {
  const accounts = await listAccounts();
  return new Map(accounts.map((a) => [a.id, a]));
}

async function save(result: BuildResult): Promise<FinanceActionResult> {
  if (!result.ok) return { errors: result.errors };
  try {
    await insertTransactions(result.rows);
  } catch (err) {
    console.error("[finanzas] no se pudo guardar:", err);
    return { errors: ["No se pudo guardar. Probá de nuevo."] };
  }
  revalidatePath("/finanzas");
  return { errors: [] };
}

export async function createMovementAction(input: {
  accountId: string;
  direction: Direction;
  amount: number | null;
  category: string;
  date: string;
  description: string;
}): Promise<FinanceActionResult> {
  const accounts = await accountsById();
  return save(
    buildMovement({
      account: accounts.get(input.accountId),
      direction: input.direction,
      amount: input.amount,
      category: input.category,
      date: input.date,
      description: input.description,
    })
  );
}

export async function createTransferAction(input: {
  fromId: string;
  toId: string;
  amount: number | null;
  date: string;
  description: string;
}): Promise<FinanceActionResult> {
  const accounts = await accountsById();
  return save(
    buildTransfer({
      from: accounts.get(input.fromId),
      to: accounts.get(input.toId),
      amount: input.amount,
      date: input.date,
      description: input.description,
      groupId: randomUUID(),
    })
  );
}

export async function createDollarTradeAction(input: {
  side: "buy" | "sell";
  pesosAccountId: string;
  dollarsAccountId: string;
  usd: number | null;
  ars: number | null;
  date: string;
  description: string;
}): Promise<FinanceActionResult> {
  const accounts = await accountsById();
  return save(
    buildDollarTrade({
      side: input.side,
      pesosAccount: accounts.get(input.pesosAccountId),
      dollarsAccount: accounts.get(input.dollarsAccountId),
      usd: input.usd,
      ars: input.ars,
      date: input.date,
      description: input.description,
      groupId: randomUUID(),
    })
  );
}

export async function adjustBalanceAction(input: {
  accountId: string;
  counted: number | null;
  date: string;
}): Promise<FinanceActionResult> {
  const accounts = await accountsById();
  const result = buildBalanceAdjustment({
    account: accounts.get(input.accountId),
    counted: input.counted,
    date: input.date,
  });
  if (result.ok && result.rows.length === 0) {
    return { errors: [], info: "El saldo ya coincide, no hace falta ajustar." };
  }
  return save(result);
}

export async function deleteTransactionAction(id: string): Promise<void> {
  await deleteTransaction(id);
  revalidatePath("/finanzas");
}
