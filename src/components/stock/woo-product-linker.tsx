"use client";

import { useState, useTransition } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { linkWcProductAction, searchWcProductsAction } from "@/app/(app)/stock/actions";
import { useSyncStatus } from "@/components/layout/sync-status-context";
import type { WcProductOption } from "@/lib/woocommerce/search";

/** Vincula el artículo con un producto que ya existe en la web, para no duplicarlo. */
export function WooProductLinker({
  articleId,
  linkedId,
  defaultQuery,
}: {
  articleId: string;
  linkedId: number | null;
  defaultQuery: string;
}) {
  const [query, setQuery] = useState(defaultQuery);
  const [results, setResults] = useState<WcProductOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { setSyncing, setIdle, setError: setSyncError } = useSyncStatus();

  function search() {
    setError(null);
    startTransition(async () => {
      try {
        setResults(await searchWcProductsAction(query));
      } catch (err) {
        console.error("[stock] no se pudo buscar en la web:", err);
        setError("No se pudo buscar en la web. Probá de nuevo.");
      }
    });
  }

  function link(productId: number) {
    setError(null);
    setSyncing();
    startTransition(async () => {
      try {
        await linkWcProductAction(articleId, productId);
        setResults(null);
        setIdle();
      } catch (err) {
        console.error("[stock] no se pudo vincular:", err);
        setError("No se pudo vincular. Probá de nuevo.");
        setSyncError();
      }
    });
  }

  return (
    <div className="space-y-2 rounded-lg bg-muted/40 p-3">
      <p className="text-sm">
        {linkedId ? (
          <>
            Vinculado con el producto <span className="font-medium">#{linkedId}</span> de la web.
          </>
        ) : (
          "Todavía no está vinculado con un producto de la web."
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                search();
              }
            }}
            placeholder="Buscar en la web…"
            className="h-9 w-full rounded-lg border border-input bg-card pr-3 pl-9 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
          />
        </div>
        <Button type="button" variant="outline" size="sm" onClick={search} disabled={pending}>
          {linkedId ? "Cambiar vínculo" : "Buscar"}
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {results && results.length === 0 && (
        <p className="text-sm text-muted-foreground">No hay productos con ese nombre en la web.</p>
      )}
      {results && results.length > 0 && (
        <div className="divide-y rounded-lg bg-card ring-1 ring-border">
          {results.map((p) => (
            <div key={p.id} className="flex items-center gap-3 px-3 py-2">
              {p.image ? (
                // eslint-disable-next-line @next/next/no-img-element -- imagen externa de la tienda
                <img src={p.image} alt="" className="size-10 rounded object-cover" />
              ) : (
                <div className="size-10 rounded bg-muted" />
              )}
              <div className="flex-1 text-sm">
                <div className="font-medium">{p.name}</div>
                <div className="text-xs text-muted-foreground">
                  #{p.id} · precio en la web: {p.price || "sin precio"}
                </div>
              </div>
              <Button type="button" size="sm" onClick={() => link(p.id)} disabled={pending}>
                Vincular
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
