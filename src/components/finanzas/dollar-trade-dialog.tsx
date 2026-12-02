"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { blurOnWheel } from "@/lib/blur-on-wheel";
import { createDollarTradeAction } from "@/app/(app)/finanzas/actions";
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

type RateDefaults = { buy: number | null; sell: number | null };

export function DollarTradeDialog({
  accounts,
  today,
  rates,
}: {
  accounts: ClientAccount[];
  today: string;
  rates: RateDefaults;
}) {
  return (
    <FinanceDialog triggerLabel="Comprar / vender dólares" title="Comprar o vender dólares">
      {(close) => <DollarTradeForm accounts={accounts} today={today} rates={rates} onDone={close} />}
    </FinanceDialog>
  );
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function DollarTradeForm({
  accounts,
  today,
  rates,
  onDone,
}: {
  accounts: ClientAccount[];
  today: string;
  rates: RateDefaults;
  onDone: () => void;
}) {
  const pesosAccounts = accounts.filter((a) => a.currency === "ARS");
  const dollarsAccounts = accounts.filter((a) => a.currency === "USD");
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [pesosAccountId, setPesosAccountId] = useState(pesosAccounts[0]?.id ?? "");
  const [dollarsAccountId, setDollarsAccountId] = useState(dollarsAccounts[0]?.id ?? "");
  const [usd, setUsd] = useState<number | null>(null);
  const [rate, setRate] = useState<number | null>(null); // null = la del día según el sentido
  const [arsManual, setArsManual] = useState<number | null>(null); // null = USD × cotización
  const [date, setDate] = useState(today);
  const [description, setDescription] = useState("");
  const { errors, info, pending, submit } = useFinanceSubmit(onDone);

  // Comprar dólares se paga al dólar venta; venderlos se cobra al dólar compra.
  const effectiveRate = rate ?? (side === "buy" ? rates.sell : rates.buy);
  const ars = arsManual ?? (usd !== null && effectiveRate !== null ? round2(usd * effectiveRate) : null);
  // Si se corrigieron los pesos, la cotización pasa a ser pesos ÷ dólares.
  const shownRate =
    arsManual !== null && usd ? Math.round((arsManual / usd) * 10000) / 10000 : effectiveRate;

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(() =>
          createDollarTradeAction({ side, pesosAccountId, dollarsAccountId, usd, ars, date, description })
        );
      }}
    >
      <Field label="Operación" htmlFor="fx_side">
        <select
          id="fx_side"
          className={selectClass}
          value={side}
          onChange={(e) => {
            setSide(e.target.value as "buy" | "sell");
            setRate(null);
            setArsManual(null);
          }}
        >
          <option value="buy">Comprar dólares (salen pesos)</option>
          <option value="sell">Vender dólares (entran pesos)</option>
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Cuenta en pesos" htmlFor="fx_pesos">
          <AccountSelect
            id="fx_pesos"
            accounts={pesosAccounts}
            value={pesosAccountId}
            onChange={setPesosAccountId}
          />
        </Field>
        <Field label="Cuenta en dólares" htmlFor="fx_dollars">
          <AccountSelect
            id="fx_dollars"
            accounts={dollarsAccounts}
            value={dollarsAccountId}
            onChange={setDollarsAccountId}
          />
        </Field>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Field label="Dólares" htmlFor="fx_usd">
          <Input
            id="fx_usd"
            type="number"
            min="0"
            step="any"
            onWheel={blurOnWheel}
            value={usd ?? ""}
            onChange={(e) => {
              setUsd(toNumber(e.target.value));
              setArsManual(null);
            }}
          />
        </Field>
        <Field label="Cotización" htmlFor="fx_rate">
          <Input
            id="fx_rate"
            type="number"
            min="0"
            step="any"
            onWheel={blurOnWheel}
            value={shownRate ?? ""}
            onChange={(e) => {
              setRate(toNumber(e.target.value));
              setArsManual(null);
            }}
          />
        </Field>
        <Field label="Pesos" htmlFor="fx_ars">
          <Input
            id="fx_ars"
            type="number"
            min="0"
            step="any"
            onWheel={blurOnWheel}
            value={ars ?? ""}
            onChange={(e) => setArsManual(toNumber(e.target.value))}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Fecha" htmlFor="fx_date">
          <Input id="fx_date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Descripción (opcional)" htmlFor="fx_description">
          <Input id="fx_description" value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
      </div>
      <FormMessages errors={errors} info={info} />
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Guardando..." : side === "buy" ? "Comprar" : "Vender"}
      </Button>
    </form>
  );
}
