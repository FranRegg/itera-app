"use client";

import { useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { FinanceActionResult } from "@/app/(app)/finanzas/actions";
import type { Currency } from "@/lib/supabase/types";

export type ClientAccount = { id: string; name: string; currency: Currency; balance: number };

export const selectClass =
  "h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function toNumber(value: string): number | null {
  return value.trim() === "" ? null : Number(value);
}

export function FinanceDialog({
  triggerLabel,
  title,
  children,
}: {
  triggerLabel: string;
  title: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">{triggerLabel}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {children(() => setOpen(false))}
      </DialogContent>
    </Dialog>
  );
}

/** Envío de los formularios de Finanzas: errores, aviso informativo y cierre al terminar bien. */
export function useFinanceSubmit(onDone: () => void) {
  const [errors, setErrors] = useState<string[]>([]);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(action: () => Promise<FinanceActionResult>) {
    setErrors([]);
    setInfo(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.errors.length > 0) setErrors(result.errors);
        else if (result.info) setInfo(result.info);
        else onDone();
      } catch (err) {
        console.error("[finanzas] error al guardar:", err);
        setErrors(["No se pudo guardar. Probá de nuevo."]);
      }
    });
  }

  return { errors, info, pending, submit };
}

export function FormMessages({ errors, info }: { errors: string[]; info: string | null }) {
  return (
    <>
      {errors.length > 0 && (
        <ul className="space-y-1 text-sm text-destructive">
          {errors.map((err) => (
            <li key={err}>{err}</li>
          ))}
        </ul>
      )}
      {info && <p className="text-sm text-muted-foreground">{info}</p>}
    </>
  );
}

export function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

export function AccountSelect({
  id,
  accounts,
  value,
  onChange,
}: {
  id?: string;
  accounts: ClientAccount[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    <select id={id} className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>
      {accounts.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name}
        </option>
      ))}
    </select>
  );
}
