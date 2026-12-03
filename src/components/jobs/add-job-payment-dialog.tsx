"use client";

import { useState, useTransition } from "react";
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
import { addJobPaymentAction } from "@/app/(app)/trabajos/actions";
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
  suggestedAmount,
}: {
  jobId: string;
  accounts: { id: string; name: string; currency: Currency }[];
  defaultDate: string;
  defaultRate: number | null;
  suggestedAmount: number | null;
}) {
  const [open, setOpen] = useState(false);
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [amount, setAmount] = useState<number | null>(suggestedAmount);
  const [rate, setRate] = useState<number | null>(defaultRate);
  const [date, setDate] = useState(defaultDate);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, startTransition] = useTransition();
  const currency = accounts.find((a) => a.id === accountId)?.currency;

  function handleOpenChange(next: boolean) {
    if (saving) return;
    if (next) {
      setAmount(suggestedAmount);
      setErrors([]);
    }
    setOpen(next);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await addJobPaymentAction(jobId, {
        accountId,
        amount,
        rate: currency === "USD" ? rate : null,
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
              onChange={(e) => setAccountId(e.target.value)}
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
                onChange={(e) => setAmount(toNumber(e.target.value))}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="payment_date">Fecha</Label>
              <Input id="payment_date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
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
