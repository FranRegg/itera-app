"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { recalculatePricesAction, saveMarginsAction } from "@/app/(app)/precios/pricing-actions";
import type { PricingRunSummary, PricingSettings } from "@/lib/supabase/types";

export type MarginCategory = {
  id: string;
  name: string;
  margin_pct: number | null;
  articles: number;
};

const dateTime = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Argentina/Buenos_Aires",
});
const ars = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

function summaryText(s: PricingRunSummary): string {
  if (!s.ok) return s.error ?? "No se pudieron recalcular los precios.";
  return (
    `Blue ${ars.format(s.blue_sell ?? 0)} → dólar usado ${ars.format(s.dollar_used ?? 0)} · ` +
    `${s.recalculated} con precio automático · ${s.changed} cambiaron · ${s.published} subidos a la web` +
    (s.publish_errors > 0 ? ` · ${s.publish_errors} con error al subir` : "")
  );
}

export function MarginsPanel({
  settings,
  categories,
}: {
  settings: PricingSettings;
  categories: MarginCategory[];
}) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const last = settings.last_run_summary;

  function run(action: () => Promise<PricingRunSummary>) {
    setMessage(null);
    startTransition(async () => {
      try {
        setMessage(summaryText(await action()));
      } catch (err) {
        console.error("[precios] error en márgenes:", err);
        setMessage(err instanceof Error ? err.message : "No se pudo guardar.");
      }
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {settings.last_run_at && last
          ? `Última actualización: ${dateTime.format(new Date(settings.last_run_at))} · ${summaryText(last)}`
          : "Todavía no se recalcularon precios."}
      </p>
      <form className="space-y-4" action={(formData) => run(() => saveMarginsAction(formData))}>
        <div className="flex flex-wrap gap-4">
          <div className="space-y-1">
            <Label htmlFor="blue_offset">Ajuste sobre el blue ($)</Label>
            <Input
              id="blue_offset"
              name="blue_offset"
              type="number"
              min={0}
              step="1"
              defaultValue={settings.blue_offset}
              className="w-32"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="rounding">Redondeo hacia arriba ($)</Label>
            <Input
              id="rounding"
              name="rounding"
              type="number"
              min={1}
              step="1"
              defaultValue={settings.rounding}
              className="w-32"
            />
          </div>
        </div>
        <div className="divide-y rounded-lg ring-1 ring-border">
          {categories.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-4 px-3 py-2">
              <div>
                <div className="font-medium">{c.name}</div>
                <div className="text-xs text-muted-foreground">{c.articles} artículos</div>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  name={`margin:${c.id}`}
                  type="number"
                  min={0}
                  step="0.1"
                  placeholder="Manual"
                  defaultValue={c.margin_pct ?? ""}
                  className="w-28"
                />
                <span className="text-sm text-muted-foreground">%</span>
              </div>
            </div>
          ))}
          {categories.length === 0 && (
            <p className="px-3 py-4 text-sm text-muted-foreground">No hay categorías todavía.</p>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Vacío = precio manual (por ejemplo iPhone, iPad, MacBook).
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? "Guardando…" : "Guardar y recalcular"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => run(recalculatePricesAction)}
          >
            Recalcular ahora
          </Button>
        </div>
      </form>
      {message && <p className="text-sm">{message}</p>}
    </div>
  );
}
