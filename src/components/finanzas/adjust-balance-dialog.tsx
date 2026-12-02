"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { blurOnWheel } from "@/lib/blur-on-wheel";
import { formatMoney } from "@/lib/finance/format";
import { adjustBalanceAction } from "@/app/(app)/finanzas/actions";
import {
  AccountSelect,
  Field,
  FinanceDialog,
  FormMessages,
  toNumber,
  useFinanceSubmit,
  type ClientAccount,
} from "./finance-dialog";

export function AdjustBalanceDialog({ accounts, today }: { accounts: ClientAccount[]; today: string }) {
  return (
    <FinanceDialog triggerLabel="Ajustar saldo" title="Ajustar saldo (conteo)">
      {(close) => <AdjustBalanceForm accounts={accounts} today={today} onDone={close} />}
    </FinanceDialog>
  );
}

function AdjustBalanceForm({
  accounts,
  today,
  onDone,
}: {
  accounts: ClientAccount[];
  today: string;
  onDone: () => void;
}) {
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [counted, setCounted] = useState<number | null>(null);
  const [date, setDate] = useState(today);
  const { errors, info, pending, submit } = useFinanceSubmit(onDone);
  const account = accounts.find((a) => a.id === accountId);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(() => adjustBalanceAction({ accountId, counted, date }));
      }}
    >
      <Field label="Cuenta" htmlFor="adj_account">
        <AccountSelect id="adj_account" accounts={accounts} value={accountId} onChange={setAccountId} />
      </Field>
      {account && (
        <p className="text-sm text-muted-foreground">
          Saldo en el sistema: {formatMoney(account.balance, account.currency)}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label={`Saldo contado (${account?.currency ?? "—"})`} htmlFor="adj_counted">
          <Input
            id="adj_counted"
            type="number"
            step="any"
            onWheel={blurOnWheel}
            value={counted ?? ""}
            onChange={(e) => setCounted(toNumber(e.target.value))}
          />
        </Field>
        <Field label="Fecha" htmlFor="adj_date">
          <Input id="adj_date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </div>
      <FormMessages errors={errors} info={info} />
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Guardando..." : "Ajustar"}
      </Button>
    </form>
  );
}
