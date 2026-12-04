"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { setAgreedPriceAction } from "@/app/(app)/trabajos/actions";
import { formatMoney } from "@/lib/finance/format";
import { blurOnWheel } from "@/lib/blur-on-wheel";
import type { Currency } from "@/lib/supabase/types";

export function AgreedPriceForm({
  jobId,
  agreedPrice,
  currency,
  dolarVenta,
}: {
  jobId: string;
  agreedPrice: number | null;
  currency: Currency;
  dolarVenta: number | null;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(agreedPrice === null ? "" : String(agreedPrice));
  const [valueCurrency, setValueCurrency] = useState<Currency>(currency);
  const [error, setError] = useState<string | null>(null);
  const [saving, startTransition] = useTransition();

  function save() {
    const parsed = value.trim() === "" ? null : Number(value);
    startTransition(async () => {
      setError(null);
      const result = await setAgreedPriceAction(jobId, parsed, valueCurrency);
      if (result.errors.length > 0) setError(result.errors[0]);
      else setEditing(false);
    });
  }

  if (!editing) {
    return (
      <div className="space-y-1">
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-semibold">
            {agreedPrice === null ? "—" : formatMoney(agreedPrice, currency)}
          </span>
          <Button variant="link" size="sm" className="h-auto p-0" onClick={() => setEditing(true)}>
            {agreedPrice === null ? "Cargar" : "Editar"}
          </Button>
        </div>
        {agreedPrice !== null && currency === "USD" && (
          <p className="text-xs text-muted-foreground">
            {dolarVenta && dolarVenta > 0
              ? `≈ ${formatMoney(agreedPrice * dolarVenta, "ARS")} al dólar venta`
              : "Sin dólar venta: los cobros en pesos necesitan su blue venta."}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <div className="flex gap-2">
        <select
          aria-label="Moneda del precio acordado"
          className="h-9 rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          value={valueCurrency}
          onChange={(e) => setValueCurrency(e.target.value as Currency)}
        >
          <option value="ARS">ARS</option>
          <option value="USD">USD</option>
        </select>
        <Input
          type="number"
          min="0"
          step="any"
          className="w-36"
          autoFocus
          onWheel={blurOnWheel}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <Button size="sm" disabled={saving} onClick={save}>
          Guardar
        </Button>
        <Button size="sm" variant="ghost" disabled={saving} onClick={() => setEditing(false)}>
          Cancelar
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
