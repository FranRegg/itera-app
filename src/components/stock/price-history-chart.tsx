"use client";

import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { PurchasePriceHistoryRow } from "@/lib/supabase/types";
import { Button } from "@/components/ui/button";

export function PriceHistoryChart({ rows }: { rows: PurchasePriceHistoryRow[] }) {
  const [mode, setMode] = useState<"usd" | "ars">("usd");

  const data = useMemo(
    () =>
      rows.map((r) => ({
        date: new Date(r.movement_date).toLocaleDateString("es-AR", {
          day: "2-digit",
          month: "2-digit",
          year: "2-digit",
        }),
        value: mode === "usd" ? r.unit_price_usd : r.currency === "ARS" ? r.unit_price : r.unit_price * r.exchange_rate,
      })),
    [rows, mode]
  );

  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Todavía no hay compras registradas para este artículo.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <Button
          size="sm"
          variant={mode === "usd" ? "default" : "outline"}
          onClick={() => setMode("usd")}
        >
          USD
        </Button>
        <Button
          size="sm"
          variant={mode === "ars" ? "default" : "outline"}
          onClick={() => setMode("ars")}
        >
          ARS nominal
        </Button>
      </div>
      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
            <XAxis dataKey="date" fontSize={12} tickMargin={8} />
            <YAxis fontSize={12} width={60} />
            <Tooltip
              formatter={(value) => {
                const n = Number(value ?? 0);
                return mode === "usd" ? `USD ${n.toFixed(2)}` : `ARS ${n.toFixed(0)}`;
              }}
            />
            <Line type="monotone" dataKey="value" stroke="currentColor" strokeWidth={2} dot={{ r: 3 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
