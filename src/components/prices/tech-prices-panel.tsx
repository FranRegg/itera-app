"use client";

import { Fragment, useCallback, useState, useTransition } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Loader2, Plus, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  markTechReviewedAction,
  readCompetitorsAction,
  saveTechPricesAction,
  setTechStockAction,
  type TechPriceChange,
} from "@/app/(app)/precios/tech-actions";
import type { CompetitorStore } from "@/lib/supabase/types";
import type { StoreMatch } from "@/lib/tech-prices/match";
import { rowStock, STALE_DAYS, type TechColor } from "@/lib/tech-prices/group";
import { STORE_NOTES } from "@/lib/tech-prices/stores";


export type TechPanelRow = {
  id: string;
  productId: number;
  productName: string;
  label: string;
  price: number | null;
  varies: boolean;
  simple: boolean;
  colors: TechColor[];
  days: number;
  matches: Partial<Record<CompetitorStore, StoreMatch>>;
  lowest: number | null;
};

export type StoreStatus = {
  store: CompetitorStore;
  label: string;
  lastOkAt: string | null;
  error: string | null;
};

const usd = (n: number | null) => (n === null ? "—" : `US$ ${n.toLocaleString("es-AR")}`);
const date = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Argentina/Buenos_Aires",
});

function parsePrice(text: string): number | null {
  const t = text.trim().replace(/\./g, "").replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : NaN;
}

/** Botón de stock: con stock ofrece "Sin stock"; sin stock muestra el estado y ofrece reponer. Cambia la web al instante. */
function StockButton({
  inStock,
  pending,
  disabled,
  label,
  onToggle,
}: {
  inStock: boolean;
  pending: boolean;
  disabled: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center gap-1.5 whitespace-nowrap">
      {!inStock && (
        <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">Sin stock</span>
      )}
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-7 px-2 text-xs"
        onClick={onToggle}
        disabled={disabled}
        aria-label={`${inStock ? "Marcar sin stock" : "Volver a poner en stock"} ${label}`}
      >
        {pending ? <Loader2 className="size-3 animate-spin" /> : inStock ? "Sin stock" : "Reponer"}
      </Button>
    </div>
  );
}

export function TechPricesPanel({
  rows,
  stores,
  dollar,
}: {
  rows: TechPanelRow[];
  stores: StoreStatus[];
  dollar: number | null;
}) {
  // Precio nuevo por fila (clave = id de fila) o por color (clave = "v<idVariante>").
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [reading, startReading] = useTransition();
  const [saving, startSaving] = useTransition();
  const [readMsg, setReadMsg] = useState<string | null>(null);
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const read = useCallback(() => {
    setReadMsg(null);
    startReading(async () => {
      try {
        const result = await readCompetitorsAction();
        const failed = result.filter((r) => !r.ok).length;
        if (failed > 0) setReadMsg(`${failed} tienda(s) no se pudieron leer: mirá el detalle arriba.`);
      } catch (err) {
        console.error("[precios] error leyendo la competencia:", err);
        setReadMsg("No se pudo leer la competencia.");
      }
    });
  }, []);

  // La competencia se lee solo a mano (botón "Actualizar competencia"), nunca sola.

  const stale = rows.filter((r) => r.days > STALE_DAYS).length;

  const [reviewing, startReviewing] = useTransition();
  const [reviewMsg, setReviewMsg] = useState<string | null>(null);
  const markReviewed = () => {
    setReviewMsg(null);
    startReviewing(async () => {
      const result = await markTechReviewedAction().catch(() => ({ ok: false as const, error: "No se pudo guardar la revisión." }));
      if (!result.ok) setReviewMsg(result.error);
    });
  };

  function collectChanges(): TechPriceChange[] | string {
    const changes: TechPriceChange[] = [];
    for (const r of rows) {
      const rowPrice = parsePrice(edits[r.id] ?? "");
      if (Number.isNaN(rowPrice)) return `Precio inválido en ${r.productName} · ${r.label}`;
      if (rowPrice !== null) {
        changes.push(
          r.simple
            ? { productId: r.productId, variationIds: [], simple: true, price: rowPrice }
            : { productId: r.productId, variationIds: r.colors.map((c) => c.variationId), price: rowPrice },
        );
        continue;
      }
      for (const c of r.colors) {
        const p = parsePrice(edits[`v${c.variationId}`] ?? "");
        if (Number.isNaN(p)) return `Precio inválido en ${r.productName} · ${r.label} · ${c.color}`;
        if (p !== null) changes.push({ productId: r.productId, variationIds: [c.variationId], price: p });
      }
    }
    return changes;
  }

  const pendingChanges = collectChanges();
  const count =
    typeof pendingChanges === "string"
      ? 0
      : pendingChanges.reduce((n, c) => n + (c.simple ? 1 : c.variationIds.length), 0);

  function save() {
    const changes = collectChanges();
    if (typeof changes === "string") {
      setSaveMsg({ ok: false, text: changes });
      return;
    }
    setSaveMsg(null);
    startSaving(async () => {
      try {
        const { updated, errors } = await saveTechPricesAction(changes);
        if (errors.length === 0) setEdits({});
        setSaveMsg({
          ok: errors.length === 0,
          text: `${updated} precio(s) actualizado(s) en la web.${errors.length ? ` Errores: ${errors.join(" · ")}` : ""}`,
        });
      } catch (err) {
        console.error("[precios] error subiendo precios:", err);
        setSaveMsg({ ok: false, text: err instanceof Error ? err.message : "No se pudieron subir los precios." });
      }
    });
  }

  const setEdit = (key: string, value: string) => setEdits((e) => ({ ...e, [key]: value }));

  // Cambio de stock en curso (clave de fila o "v<idVariante>"); uno por vez.
  const [stockPending, setStockPending] = useState<string | null>(null);
  const [stockError, setStockError] = useState<string | null>(null);

  async function changeStock(key: string, row: TechPanelRow, variationIds: number[], inStock: boolean) {
    setStockError(null);
    setStockPending(key);
    try {
      const r = await setTechStockAction({ productId: row.productId, simple: row.simple, variationIds, inStock });
      if (!r.ok) setStockError(`${row.productName} ${row.label}: ${r.error}`);
    } catch (err) {
      console.error("[precios] error cambiando el stock:", err);
      setStockError(`${row.productName} ${row.label}: no se pudo cambiar el stock en la web.`);
    } finally {
      setStockPending(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 text-sm">
          {stale > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium text-amber-700">
                {stale} precio(s) sin revisar hace más de {STALE_DAYS} días
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={markReviewed}
                disabled={reviewing}
              >
                {reviewing && <Loader2 className="size-3 animate-spin" />}
                Marcar todo como revisado
              </Button>
              {reviewMsg && <span className="text-xs text-destructive">{reviewMsg}</span>}
            </div>
          ) : (
            <p className="text-emerald-700">Todos los precios se revisaron en los últimos {STALE_DAYS} días.</p>
          )}
          {dollar !== null && (
            <p className="text-muted-foreground">
              Dólar de hoy (blue + ajuste): ${dollar.toLocaleString("es-AR")}
            </p>
          )}
          <ul className="text-xs text-muted-foreground">
            {stores.map((s) => (
              <li key={s.store}>
                {s.label}: {s.lastOkAt ? `leído ${date.format(new Date(s.lastOkAt))}` : "sin leer todavía"}
                {s.error && <span className="text-destructive"> · no se pudo leer la última vez ({s.error})</span>}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col items-end gap-1">
          <div className="flex flex-wrap justify-end gap-2">
            <Button asChild>
              <Link href="/precios/nuevo-producto">
                <Plus />
                Cargar producto nuevo
              </Link>
            </Button>
          <Button variant="outline" onClick={read} disabled={reading}>
            <RefreshCw className={reading ? "animate-spin" : ""} />
            {reading ? "Leyendo competencia…" : "Actualizar competencia"}
          </Button>
          </div>
          {readMsg && <span className="text-xs text-destructive">{readMsg}</span>}
        </div>
      </div>

      {stockError && <p className="text-sm text-destructive">{stockError}</p>}

      <div className="overflow-hidden rounded-lg border">
        {/* La tabla scrollea por dentro para que el encabezado con las tiendas quede fijo arriba. */}
        <Table containerClassName="max-h-[calc(100dvh-10rem)] overflow-auto">
          <TableHeader className="sticky top-0 z-10 bg-muted [&_th]:shadow-[inset_0_-1px_0_var(--border)]">
            <TableRow>
              <TableHead>Producto</TableHead>
              <TableHead className="text-right">Tu precio</TableHead>
              {stores.map((s) => (
                <TableHead key={s.store} className="text-right" title={STORE_NOTES[s.store]}>
                  {s.label}
                  {STORE_NOTES[s.store] && <span className="text-amber-600">*</span>}
                </TableHead>
              ))}
              <TableHead className="text-right">Más bajo</TableHead>
              <TableHead className="text-right">Sin revisar</TableHead>
              <TableHead>Stock</TableHead>
              <TableHead className="w-32">Precio nuevo</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={stores.length + 6} className="py-6 text-center text-muted-foreground">
                  No hay productos de tecnología publicados en la web.
                </TableCell>
              </TableRow>
            )}
            {rows.map((r) => {
              const isStale = r.days > STALE_DAYS;
              const expanded = open[r.id] ?? false;
              const cheaper = r.lowest !== null && r.price !== null && r.lowest < r.price;
              const stock = rowStock(r);
              const manyColors = r.colors.length > 1;
              const toggleOpen = () => setOpen((o) => ({ ...o, [r.id]: !expanded }));
              return (
                <Fragment key={r.id}>
                  <TableRow className={isStale ? "bg-amber-50/60" : ""}>
                    <TableCell>
                      <div className={`font-medium ${stock.status === "out" ? "text-muted-foreground line-through" : ""}`}>
                        {r.productName}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        {r.label}
                        {manyColors && !r.varies && (
                          <button
                            type="button"
                            onClick={toggleOpen}
                            className="inline-flex items-center gap-0.5 text-primary hover:underline"
                          >
                            {expanded ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
                            colores
                          </button>
                        )}
                      </div>
                      {stock.status === "partial" && (
                        <div className="text-xs text-amber-700">Sin stock: {stock.outColors.join(", ")}</div>
                      )}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {r.varies ? (
                        <button
                          type="button"
                          onClick={toggleOpen}
                          className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                        >
                          {expanded ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
                          varía por color
                        </button>
                      ) : (
                        usd(r.price)
                      )}
                    </TableCell>
                    {stores.map((s) => {
                      const m = r.matches[s.store];
                      return (
                        <TableCell key={s.store} className="text-right whitespace-nowrap" title={m?.name}>
                          {m ? usd(m.priceUsd) : "—"}
                        </TableCell>
                      );
                    })}
                    <TableCell className={`text-right whitespace-nowrap font-medium ${cheaper ? "text-destructive" : ""}`}>
                      {usd(r.lowest)}
                    </TableCell>
                    <TableCell className={`text-right whitespace-nowrap ${isStale ? "font-medium text-amber-700" : ""}`}>
                      {r.days} {r.days === 1 ? "día" : "días"}
                    </TableCell>
                    <TableCell>
                      <StockButton
                        inStock={stock.status !== "out"}
                        pending={stockPending === r.id}
                        disabled={stockPending !== null}
                        label={`${r.productName} ${r.label}`}
                        onToggle={() =>
                          // Con algún color sin stock, el botón deja toda la fila sin stock; toda sin stock, la repone.
                          changeStock(r.id, r, r.colors.map((c) => c.variationId), stock.status === "out")
                        }
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        inputMode="decimal"
                        placeholder={r.varies ? "todos" : ""}
                        value={edits[r.id] ?? ""}
                        onChange={(e) => setEdit(r.id, e.target.value)}
                        className="h-8"
                        aria-label={`Precio nuevo ${r.productName} ${r.label}`}
                      />
                    </TableCell>
                  </TableRow>
                  {manyColors &&
                    expanded &&
                    r.colors.map((c) => (
                      <TableRow key={c.variationId} className="bg-muted/30 text-sm">
                        <TableCell className={`pl-8 text-muted-foreground ${c.inStock ? "" : "line-through"}`}>
                          {c.color}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">{usd(c.price)}</TableCell>
                        <TableCell colSpan={stores.length + 2} />
                        <TableCell>
                          <StockButton
                            inStock={c.inStock}
                            pending={stockPending === `v${c.variationId}`}
                            disabled={stockPending !== null}
                            label={`${r.productName} ${r.label} ${c.color}`}
                            onToggle={() => changeStock(`v${c.variationId}`, r, [c.variationId], !c.inStock)}
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            inputMode="decimal"
                            value={edits[`v${c.variationId}`] ?? ""}
                            onChange={(e) => setEdit(`v${c.variationId}`, e.target.value)}
                            disabled={(edits[r.id] ?? "").trim() !== ""}
                            className="h-8"
                            aria-label={`Precio nuevo ${r.productName} ${r.label} ${c.color}`}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={save} disabled={saving || count === 0}>
          {saving ? "Subiendo…" : count > 0 ? `Subir cambios a la web (${count})` : "Subir cambios a la web"}
        </Button>
        {saveMsg && (
          <span className={`text-sm ${saveMsg.ok ? "text-emerald-700" : "text-destructive"}`}>{saveMsg.text}</span>
        )}
        <span className="text-xs text-muted-foreground">
          Pasá el mouse sobre un precio de la competencia para ver cómo lo llama esa tienda.
        </span>
      </div>
      <div className="space-y-0.5 text-xs text-amber-700">
        {stores.filter((s) => STORE_NOTES[s.store]).map((s) => (
          <p key={s.store}>* {STORE_NOTES[s.store]}</p>
        ))}
      </div>
    </div>
  );
}
