"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { blurOnWheel } from "@/lib/blur-on-wheel";
import { createTransferAction } from "@/app/(app)/finanzas/actions";
import {
  AccountSelect,
  Field,
  FinanceDialog,
  FormMessages,
  toNumber,
  useFinanceSubmit,
  type ClientAccount,
} from "./finance-dialog";

export function TransferDialog({ accounts, today }: { accounts: ClientAccount[]; today: string }) {
  return (
    <FinanceDialog triggerLabel="Transferencia" title="Transferencia entre cuentas">
      {(close) => <TransferForm accounts={accounts} today={today} onDone={close} />}
    </FinanceDialog>
  );
}

function TransferForm({
  accounts,
  today,
  onDone,
}: {
  accounts: ClientAccount[];
  today: string;
  onDone: () => void;
}) {
  const [fromId, setFromId] = useState(accounts[0]?.id ?? "");
  const from = accounts.find((a) => a.id === fromId);
  // Destinos posibles: otra cuenta de la misma moneda.
  const destinations = accounts.filter((a) => a.id !== fromId && a.currency === from?.currency);
  const [toId, setToId] = useState(destinations[0]?.id ?? "");
  const [amount, setAmount] = useState<number | null>(null);
  const [date, setDate] = useState(today);
  const [description, setDescription] = useState("");
  const { errors, info, pending, submit } = useFinanceSubmit(onDone);

  function changeFrom(id: string) {
    setFromId(id);
    const currency = accounts.find((a) => a.id === id)?.currency;
    setToId(accounts.find((a) => a.id !== id && a.currency === currency)?.id ?? "");
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(() => createTransferAction({ fromId, toId, amount, date, description }));
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Desde" htmlFor="tr_from">
          <AccountSelect id="tr_from" accounts={accounts} value={fromId} onChange={changeFrom} />
        </Field>
        <Field label="Hacia" htmlFor="tr_to">
          {destinations.length > 0 ? (
            <AccountSelect id="tr_to" accounts={destinations} value={toId} onChange={setToId} />
          ) : (
            <p className="text-sm text-muted-foreground">No hay otra cuenta en esta moneda.</p>
          )}
        </Field>
      </div>
      <Field label={`Monto (${from?.currency ?? "—"})`} htmlFor="tr_amount">
        <Input
          id="tr_amount"
          type="number"
          min="0"
          step="any"
          onWheel={blurOnWheel}
          value={amount ?? ""}
          onChange={(e) => setAmount(toNumber(e.target.value))}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Fecha" htmlFor="tr_date">
          <Input id="tr_date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Descripción (opcional)" htmlFor="tr_description">
          <Input id="tr_description" value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
      </div>
      <FormMessages errors={errors} info={info} />
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Guardando..." : "Transferir"}
      </Button>
    </form>
  );
}
