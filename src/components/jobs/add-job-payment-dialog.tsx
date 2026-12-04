"use client";

import { useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { addJobPaymentAction, getBlueRateAction } from "@/app/(app)/trabajos/actions";
import { formatMoney } from "@/lib/finance/format";
import type { Pending } from "@/lib/jobs/job-status";
import { blurOnWheel } from "@/lib/blur-on-wheel";
import type { Currency } from "@/lib/supabase/types";

const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

function toNumber(value: string): number | null {
  return value.trim() === "" ? null : Number(value);
}

export function AddJobPaymentDialog({
  jobId,
  accounts,
  defaultDate,
  defaultRate,
  pending,
  agreedInUsd,
}: {
  jobId: string;
  accounts: { id: string; name: string; currency: Currency }[];
  defaultDate: string;
  defaultRate: number | null;
  /** Lo que falta cobrar, en la moneda del precio acordado. */
  pending: Pending | null;
  /** Precio acordado en USD: los cobros en pesos se pasan a USD con el blue venta del día. */
  agreedInUsd: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [amount, setAmount] = useState<number | null>(null);
  const [amountTouched, setAmountTouched] = useState(false);
  const [rate, setRate] = useState<number | null>(defaultRate);
  const [usdRate, setUsdRate] = useState<number | null>(null);
  const [rateNote, setRateNote] = useState<string | null>(null);
  const [date, setDate] = useState(defaultDate);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, startTransition] = useTransition();
  const rateRequest = useRef(0);
  const currency = accounts.find((a) => a.id === accountId)?.currency;
  const needsUsdRate = agreedInUsd && currency === "ARS";

  /** Monto sugerido para saldar lo que falta, en la moneda de la cuenta. */
  function suggestion(cur: Currency | undefined, blueVenta: number | null): number | null {
    if (!pending || !cur) return null;
    if (pending.currency === cur) return pending.amount;
    if (pending.currency === "USD" && cur === "ARS" && blueVenta) return Math.round(pending.amount * blueVenta);
    return null;
  }

  function loadBlue(forDate: string, cur: Currency | undefined) {
    if (!agreedInUsd || !/^\d{4}-\d{2}-\d{2}$/.test(forDate)) return;
    const request = ++rateRequest.current;
    setRateNote("Buscando dólar blue…");
    getBlueRateAction(forDate)
      .then((blue) => {
        if (request !== rateRequest.current) return;
        if (!blue) {
          setRateNote("No se encontró el blue de esa fecha: cargalo a mano.");
          return;
        }
        setUsdRate(blue.venta);
        const [y, m, d] = blue.date.split("-");
        setRateNote(`Blue venta del ${d}/${m}/${y}`);
        setAmount((prev) => (amountTouched ? prev : suggestion(cur, blue.venta)));
      })
      .catch(() => {
        if (request === rateRequest.current) setRateNote("No se pudo traer el blue: cargalo a mano.");
      });
  }

  function handleOpenChange(next: boolean) {
    if (saving) return;
    if (next) {
      setAmountTouched(false);
      setAmount(suggestion(currency, usdRate));
      setErrors([]);
      loadBlue(date, currency);
    }
    setOpen(next);
  }

  function changeAccount(id: string) {
    setAccountId(id);
    const cur = accounts.find((a) => a.id === id)?.currency;
    if (!amountTouched) setAmount(suggestion(cur, usdRate));
  }

  function changeDate(next: string) {
    setDate(next);
    loadBlue(next, currency);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await addJobPaymentAction(jobId, {
        accountId,
        amount,
        rate: currency === "USD" ? rate : null,
        usdRate: needsUsdRate ? usdRate : null,
        date,
      });
      if (result.errors.length > 0) setErrors(result.errors);
      else setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          + Agregar cobro
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Agregar cobro</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="payment_account">Cuenta</Label>
            <select
              id="payment_account"
              className={selectClass}
              value={accountId}
              onChange={(e) => changeAccount(e.target.value)}
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="payment_amount">Monto ({currency ?? "—"})</Label>
              <Input
                id="payment_amount"
                type="number"
                min="0"
                step="any"
                onWheel={blurOnWheel}
                value={amount ?? ""}
                onChange={(e) => {
                  setAmountTouched(true);
                  setAmount(toNumber(e.target.value));
                }}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="payment_date">Fecha</Label>
              <Input id="payment_date" type="date" value={date} onChange={(e) => changeDate(e.target.value)} />
            </div>
          </div>
          {currency === "USD" && (
            <div className="space-y-1">
              <Label htmlFor="payment_rate">Cotización del dólar</Label>
              <Input
                id="payment_rate"
                type="number"
                min="0"
                step="any"
                onWheel={blurOnWheel}
                value={rate ?? ""}
                onChange={(e) => setRate(toNumber(e.target.value))}
              />
            </div>
          )}
          {needsUsdRate && (
            <div className="space-y-1">
              <Label htmlFor="payment_usd_rate">Dólar blue venta</Label>
              <Input
                id="payment_usd_rate"
                type="number"
                min="0"
                step="any"
                onWheel={blurOnWheel}
                value={usdRate ?? ""}
                onChange={(e) => setUsdRate(toNumber(e.target.value))}
              />
              <p className="text-xs text-muted-foreground">
                {amount && usdRate && usdRate > 0
                  ? `Cubre ${formatMoney(amount / usdRate, "USD")} de la deuda`
                  : rateNote}
                {pending?.currency === "USD" && ` · Falta ${formatMoney(pending.amount, "USD")}`}
              </p>
            </div>
          )}
          {errors.length > 0 && (
            <ul className="space-y-1 text-sm text-destructive">
              {errors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" disabled={saving} onClick={() => setOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Guardando..." : "Guardar cobro"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
