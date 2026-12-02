import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Account, Transaction } from "@/lib/supabase/types";
import type { TransactionRow } from "@/lib/finance/movements";
import { monthRange } from "@/lib/dates";

export type TransactionWithAccount = Transaction & { account: { name: string } | null };

export async function listAccounts(): Promise<Account[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("accounts")
    .select("*")
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return (data as Account[]).map((a) => ({ ...a, balance: Number(a.balance) }));
}

/** Movimientos del más nuevo al más viejo, filtrados por cuenta, categoría y mes ("AAAA-MM"). */
export async function listTransactions(filters: {
  accountId?: string;
  category?: string;
  month?: string;
}): Promise<TransactionWithAccount[]> {
  const supabase = await createClient();
  let query = supabase
    .from("transactions")
    .select("*, account:accounts(name)")
    .order("tx_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (filters.accountId) query = query.eq("account_id", filters.accountId);
  if (filters.category) query = query.eq("category", filters.category);
  const range = filters.month ? monthRange(filters.month) : null;
  if (range) query = query.gte("tx_date", range.from).lt("tx_date", range.to);

  const { data, error } = await query;
  if (error) throw error;
  return (data as unknown as TransactionWithAccount[]).map((t) => ({
    ...t,
    amount: Number(t.amount),
    exchange_rate: Number(t.exchange_rate),
  }));
}

/** Un solo insert: las dos filas de una transferencia entran juntas o ninguna. */
export async function insertTransactions(rows: TransactionRow[]): Promise<void> {
  if (rows.length === 0) return;
  const supabase = await createClient();
  const { error } = await supabase.from("transactions").insert(rows);
  if (error) throw error;
}

/**
 * Borra un movimiento manual; si es parte de una transferencia o cambio de
 * moneda, borra el grupo entero. Los cobros de trabajos no se borran acá.
 */
export async function deleteTransaction(id: string): Promise<void> {
  const supabase = await createClient();
  const { data: tx, error } = await supabase
    .from("transactions")
    .select("id, job_id, transfer_group_id")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!tx) return;
  if (tx.job_id) throw new Error("Los cobros de un trabajo se borran borrando el trabajo.");

  const { error: deleteError } = tx.transfer_group_id
    ? await supabase.from("transactions").delete().eq("transfer_group_id", tx.transfer_group_id)
    : await supabase.from("transactions").delete().eq("id", id);
  if (deleteError) throw deleteError;
}
