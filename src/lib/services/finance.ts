import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Account } from "@/lib/supabase/types";

export async function listAccounts(): Promise<Account[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("accounts")
    .select("*")
    .order("sort_order", { ascending: true });
  if (error) throw error;
  return (data as Account[]).map((a) => ({ ...a, balance: Number(a.balance) }));
}
