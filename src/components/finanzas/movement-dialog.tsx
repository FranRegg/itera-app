"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { blurOnWheel } from "@/lib/blur-on-wheel";
import { manualCategories, type Direction } from "@/lib/finance/categories";
import { createMovementAction } from "@/app/(app)/finanzas/actions";
import {
  AccountSelect,
  Field,
  FinanceDialog,
  FormMessages,
  selectClass,
  toNumber,
  useFinanceSubmit,
  type ClientAccount,
} from "./finance-dialog";

export function MovementDialog({ accounts, today }: { accounts: ClientAccount[]; today: string }) {
  return (
    <FinanceDialog triggerLabel="Ingreso / Egreso" title="Nuevo ingreso o egreso">
      {(close) => <MovementForm accounts={accounts} today={today} onDone={close} />}
    </FinanceDialog>
  );
}

function MovementForm({
  accounts,
  today,
  onDone,
}: {
  accounts: ClientAccount[];
  today: string;
  onDone: () => void;
}) {
  const [direction, setDirection] = useState<Direction>("out");
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [amount, setAmount] = useState<number | null>(null);
  const [category, setCategory] = useState("");
  const [date, setDate] = useState(today);
  const [description, setDescription] = useState("");
  const { errors, info, pending, submit } = useFinanceSubmit(onDone);
  const currency = accounts.find((a) => a.id === accountId)?.currency;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(() => createMovementAction({ accountId, direction, amount, category, date, description }));
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tipo" htmlFor="mov_direction">
          <select
            id="mov_direction"
            className={selectClass}
            value={direction}
            onChange={(e) => {
              setDirection(e.target.value as Direction);
              setCategory("");
            }}
          >
            <option value="out">Egreso</option>
            <option value="in">Ingreso</option>
          </select>
        </Field>
        <Field label="Cuenta" htmlFor="mov_account">
          <AccountSelect id="mov_account" accounts={accounts} value={accountId} onChange={setAccountId} />
        </Field>
      </div>
      <Field label={`Monto (${currency ?? "—"})`} htmlFor="mov_amount">
        <Input
          id="mov_amount"
          type="number"
          min="0"
          step="any"
          onWheel={blurOnWheel}
          value={amount ?? ""}
          onChange={(e) => setAmount(toNumber(e.target.value))}
        />
      </Field>
      <Field label="Categoría" htmlFor="mov_category">
        <select
          id="mov_category"
          className={selectClass}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">Elegí una categoría...</option>
          {manualCategories(direction).map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Fecha" htmlFor="mov_date">
          <Input id="mov_date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Descripción (opcional)" htmlFor="mov_description">
          <Input id="mov_description" value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
      </div>
      <FormMessages errors={errors} info={info} />
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Guardando..." : "Guardar"}
      </Button>
    </form>
  );
}
