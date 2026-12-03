"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { applyCategoriesAction, suggestCategoriesAction } from "@/app/(app)/precios/pricing-actions";

type Suggestion = { articleId: string; name: string; category: string };

export function CategorySuggestions({ uncategorized }: { uncategorized: number }) {
  const [pending, startTransition] = useTransition();
  const [rows, setRows] = useState<Suggestion[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  function suggest() {
    setError(null);
    startTransition(async () => {
      try {
        setRows(await suggestCategoriesAction());
      } catch (err) {
        console.error("[precios] no se pudieron sugerir categorías:", err);
        setError("No se pudieron sugerir categorías. Probá de nuevo.");
      }
    });
  }

  function apply() {
    if (!rows) return;
    setError(null);
    startTransition(async () => {
      try {
        await applyCategoriesAction(rows.filter((r) => r.category.trim() !== ""));
        setRows(null);
      } catch (err) {
        console.error("[precios] no se pudieron asignar categorías:", err);
        setError("No se pudieron guardar las categorías. Probá de nuevo.");
      }
    });
  }

  if (!rows) {
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="text-muted-foreground">{uncategorized} artículos sin categoría.</span>
        {uncategorized > 0 && (
          <Button variant="outline" size="sm" onClick={suggest} disabled={pending}>
            {pending ? "Pensando…" : "Sugerir categorías con IA"}
          </Button>
        )}
        {error && <span className="text-destructive">{error}</span>}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Revisá y corregí antes de guardar. Vacío = no asignar.
      </p>
      <div className="max-h-96 divide-y overflow-y-auto rounded-lg ring-1 ring-border">
        {rows.map((r, i) => (
          <div key={r.articleId} className="flex items-center justify-between gap-4 px-3 py-1.5">
            <span className="text-sm">{r.name}</span>
            <Input
              value={r.category}
              onChange={(e) =>
                setRows(rows.map((x, j) => (j === i ? { ...x, category: e.target.value } : x)))
              }
              className="h-8 w-48"
            />
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2">
        <Button onClick={apply} disabled={pending}>
          {pending ? "Guardando…" : "Confirmar categorías"}
        </Button>
        <Button variant="outline" onClick={() => setRows(null)} disabled={pending}>
          Cancelar
        </Button>
        {error && <span className="text-sm text-destructive">{error}</span>}
      </div>
    </div>
  );
}
