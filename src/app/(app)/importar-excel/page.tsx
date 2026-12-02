"use client";

import { useState } from "react";
import * as XLSX from "xlsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { parseStockSheet } from "@/lib/import/parse-stock-sheet";
import { parseTrabajosSheet } from "@/lib/import/parse-trabajos-sheet";
import type { StockImportRow, TrabajoImportRow } from "@/lib/import/types";
import { Badge } from "@/components/ui/badge";
import {
  confirmStockImportAction,
  confirmTrabajosImportAction,
  findAlreadyImportedAction,
  suggestClientNamesAction,
} from "./actions";

type Step = "upload" | "review-stock" | "review-trabajos" | "done";
type StockRow = StockImportRow & { markedSold: boolean; alreadyImported: boolean };
type TrabajoRow = TrabajoImportRow & { clientName: string | null; alreadyImported: boolean };

function countLabel(rows: { alreadyImported: boolean }[]): string {
  const old = rows.filter((r) => r.alreadyImported).length;
  const fresh = rows.length - old;
  return old === 0 ? `${fresh} filas` : `${fresh} nuevas · ${old} ya importadas`;
}

function AlreadyImportedBadge() {
  return (
    <Badge variant="secondary" className="whitespace-nowrap">
      Ya importado
    </Badge>
  );
}

function sheetToRows(workbook: XLSX.WorkBook, name: string): unknown[][] {
  const sheet = workbook.Sheets[name];
  if (!sheet) throw new Error(`El archivo no tiene la solapa "${name}".`);
  return XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true }).slice(1);
}

const arsFormatter = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

function formatArs(value: number | null): string {
  return value === null ? "—" : arsFormatter.format(value);
}

// Con el foco en un campo numérico, la rueda del mouse cambia el valor en vez de
// scrollear: en una tabla larga eso altera cantidades sin que se note. Sacarle el
// foco hace que la rueda vuelva a scrollear la página.
function blurOnWheel(e: React.WheelEvent<HTMLInputElement>) {
  e.currentTarget.blur();
}

function NumberInput({
  value,
  onChange,
  disabled,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  disabled?: boolean;
}) {
  return (
    <Input
      type="number"
      className="w-28"
      onWheel={blurOnWheel}
      value={value ?? ""}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
    />
  );
}

function DateInput({
  value,
  onChange,
  disabled,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
  disabled?: boolean;
}) {
  const invalid = !value && !disabled;
  return (
    <Input
      type="date"
      className={invalid ? "w-36 border-destructive bg-destructive/10" : "w-36"}
      aria-invalid={invalid}
      value={value ?? ""}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value || null)}
    />
  );
}

function MissingDatesWarning({ labels }: { labels: string[] }) {
  if (labels.length === 0) return null;
  return (
    <p className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
      {labels.length === 1 ? "Hay 1 fila" : `Hay ${labels.length} filas`} con una fecha inválida en el
      Excel (marcadas en rojo): {labels.slice(0, 5).join(", ")}
      {labels.length > 5 && "…"}. Cargá la fecha correcta para poder confirmar.
    </p>
  );
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "Ocurrió un error inesperado.";
}

export default function ImportarExcelPage() {
  const [step, setStep] = useState<Step>("upload");
  const [stockRows, setStockRows] = useState<StockRow[]>([]);
  const [trabajoRows, setTrabajoRows] = useState<TrabajoRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<{
    stock: number;
    trabajos: number;
    skippedStock: number;
    skippedTrabajos: number;
    soldStock: number;
    zeroStock: number;
  } | null>(null);

  async function handleFile(file: File) {
    setLoading(true);
    setError(null);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array", cellDates: true });

      const parsedStock = parseStockSheet(sheetToRows(workbook, "Stock"));
      const parsedTrabajos = parseTrabajosSheet(sheetToRows(workbook, "Trabajos"));

      let imported: { stock: string[]; jobs: string[] };
      try {
        imported = await findAlreadyImportedAction({
          stock: parsedStock.map((r) => r.importHash),
          jobs: parsedTrabajos.map((r) => r.importHash),
        });
      } catch (err) {
        console.error("[importar-excel] falló el chequeo de duplicados:", err);
        throw new Error(
          "No se pudo verificar qué filas ya estaban importadas. ¿Está aplicada la migración 0005 en Supabase?"
        );
      }
      const importedStock = new Set(imported.stock);
      const importedJobs = new Set(imported.jobs);
      const newTrabajos = parsedTrabajos.filter((r) => !importedJobs.has(r.importHash));

      // Gemini solo para los trabajos nuevos. Si falla no bloqueamos la
      // importación: el cliente se carga a mano.
      const clientByHash = new Map<string, string | null>();
      try {
        const suggestions = await suggestClientNamesAction(newTrabajos.map((r) => r.description));
        newTrabajos.forEach((r, i) => clientByHash.set(r.importHash, suggestions[i] ?? null));
      } catch (err) {
        console.error("[importar-excel] falló la sugerencia de clientes:", err);
        setError("No se pudieron sugerir nombres de cliente con IA; completalos a mano si querés.");
      }

      setStockRows(
        parsedStock.map((r) => ({
          ...r,
          markedSold: r.suggestedSold,
          alreadyImported: importedStock.has(r.importHash),
        }))
      );
      setTrabajoRows(
        parsedTrabajos.map((r) => ({
          ...r,
          clientName: clientByHash.get(r.importHash) ?? null,
          alreadyImported: importedJobs.has(r.importHash),
        }))
      );
      setStep("review-stock");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirm() {
    setLoading(true);
    setError(null);
    try {
      const newStock = stockRows.filter((r) => !r.alreadyImported);
      const newTrabajos = trabajoRows.filter((r) => !r.alreadyImported);
      const stockResult = await confirmStockImportAction(newStock);
      const trabajosResult = await confirmTrabajosImportAction(newTrabajos);
      setSummary({
        stock: stockResult.created,
        trabajos: trabajosResult.inserted,
        skippedStock: stockRows.length - newStock.length + stockResult.skipped,
        skippedTrabajos: trabajoRows.length - trabajosResult.inserted,
        soldStock: stockResult.soldSkipped,
        zeroStock: stockResult.zeroSkipped,
      });
      setStep("done");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  const missingDates = [
    ...stockRows
      .filter((r) => !r.alreadyImported && r.detail && !r.purchaseDate)
      .map((r) => `Stock: ${r.detail}`),
    ...trabajoRows
      .filter((r) => !r.alreadyImported && r.description && !r.jobDate)
      .map((r) => `Trabajos: ${r.description}`),
  ];

  const errorBanner = error && (
    <p className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
      {error}
    </p>
  );

  if (step === "upload") {
    return (
      <div className="mx-auto max-w-lg space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Importar ITera.xlsx</CardTitle>
            <p className="text-sm text-muted-foreground">
              Migración inicial de las solapas Stock y Trabajos. Se hace una sola vez.
            </p>
          </CardHeader>
          <CardContent>
            <Input
              type="file"
              accept=".xlsx"
              disabled={loading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFile(file);
              }}
            />
            {loading && (
              <p className="mt-4 text-sm text-muted-foreground">
                Leyendo el archivo y sugiriendo nombres de cliente con IA...
              </p>
            )}
          </CardContent>
        </Card>
        {errorBanner}
      </div>
    );
  }

  if (step === "review-stock") {
    const updateStock = (i: number, patch: Partial<StockRow>) =>
      setStockRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">Revisar Stock ({countLabel(stockRows)})</h1>
        {errorBanner}
        <MissingDatesWarning labels={missingDates} />
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Detalle</TableHead>
                  <TableHead>Cant.</TableHead>
                  <TableHead>Compra</TableHead>
                  <TableHead>Venta</TableHead>
                  <TableHead>Ya vendido</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stockRows.map((row, i) => (
                  <TableRow key={i} className={row.alreadyImported ? "opacity-50" : undefined}>
                    <TableCell>
                      <DateInput
                        value={row.purchaseDate}
                        disabled={row.alreadyImported}
                        onChange={(v) => updateStock(i, { purchaseDate: v })}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Input
                          value={row.detail}
                          disabled={row.alreadyImported}
                          onChange={(e) => updateStock(i, { detail: e.target.value })}
                        />
                        {row.alreadyImported && <AlreadyImportedBadge />}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        className="w-20"
                        onWheel={blurOnWheel}
                        value={row.quantity}
                        disabled={row.alreadyImported}
                        onChange={(e) => updateStock(i, { quantity: Number(e.target.value) })}
                      />
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {row.purchasePrice
                        ? `${row.purchasePrice.currency} ${row.purchasePrice.amount}`
                        : "—"}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {row.salePrice ? `${row.salePrice.currency} ${row.salePrice.amount}` : "—"}
                    </TableCell>
                    <TableCell>
                      <input
                        type="checkbox"
                        checked={row.markedSold}
                        disabled={row.alreadyImported}
                        onChange={(e) => updateStock(i, { markedSold: e.target.checked })}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <Button onClick={() => setStep("review-trabajos")}>Siguiente: revisar Trabajos</Button>
      </div>
    );
  }

  if (step === "review-trabajos") {
    return (
      <TrabajosReviewStep
        rows={trabajoRows}
        setRows={setTrabajoRows}
        loading={loading}
        errorBanner={errorBanner}
        missingDates={missingDates}
        onBack={() => setStep("review-stock")}
        onConfirm={handleConfirm}
      />
    );
  }

  return (
    <Card>
      <CardContent className="pt-6">
        <p className="text-lg font-semibold">Importación terminada</p>
        <p className="text-sm text-muted-foreground">
          {summary?.stock} artículos creados en Stock, {summary?.trabajos} trabajos cargados.
        </p>
        {summary && (summary.skippedStock > 0 || summary.skippedTrabajos > 0) && (
          <p className="text-sm text-muted-foreground">
            Salteadas por estar ya importadas: {summary.skippedStock} de Stock,{" "}
            {summary.skippedTrabajos} de Trabajos.
          </p>
        )}
        {summary && (summary.soldStock > 0 || summary.zeroStock > 0) && (
          <p className="text-sm text-muted-foreground">
            No se cargaron de Stock: {summary.soldStock} marcadas como ya vendidas,{" "}
            {summary.zeroStock} con cantidad 0.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function TrabajosReviewStep({
  rows,
  setRows,
  loading,
  errorBanner,
  missingDates,
  onBack,
  onConfirm,
}: {
  rows: TrabajoRow[];
  setRows: React.Dispatch<React.SetStateAction<TrabajoRow[]>>;
  loading: boolean;
  errorBanner: React.ReactNode;
  missingDates: string[];
  onBack: () => void;
  onConfirm: () => void;
}) {
  const updateRow = (i: number, patch: Partial<TrabajoRow>) =>
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  // Total = Insumos + Mano de obra. Solo se recalcula cuando se edita uno de
  // los dos; si no, queda el Total que venía en el Excel.
  const updateCost = (i: number, patch: Pick<Partial<TrabajoRow>, "insumos" | "manoDeObra">) =>
    setRows((prev) =>
      prev.map((r, idx) => {
        if (idx !== i) return r;
        const next = { ...r, ...patch };
        return { ...next, total: (next.insumos ?? 0) + (next.manoDeObra ?? 0) };
      })
    );

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Revisar Trabajos ({countLabel(rows)})</h1>
      {errorBanner}
      <MissingDatesWarning labels={missingDates} />
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Trabajo</TableHead>
                <TableHead>Ciudad</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>Dólar compra</TableHead>
                <TableHead>Dólar venta</TableHead>
                <TableHead>Insumos</TableHead>
                <TableHead>Mano de obra</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row, i) => (
                <TableRow key={i} className={row.alreadyImported ? "opacity-50" : undefined}>
                  <TableCell>
                    <DateInput
                      value={row.jobDate}
                      disabled={row.alreadyImported}
                      onChange={(v) => updateRow(i, { jobDate: v })}
                    />
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Input
                        value={row.description}
                        disabled={row.alreadyImported}
                        onChange={(e) => updateRow(i, { description: e.target.value })}
                      />
                      {row.alreadyImported && <AlreadyImportedBadge />}
                    </div>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{row.city}</TableCell>
                  <TableCell>
                    <Input
                      value={row.clientName ?? ""}
                      disabled={row.alreadyImported}
                      onChange={(e) => updateRow(i, { clientName: e.target.value || null })}
                    />
                  </TableCell>
                  <TableCell>
                    <NumberInput
                      value={row.dolarCompra}
                      disabled={row.alreadyImported}
                      onChange={(v) => updateRow(i, { dolarCompra: v })}
                    />
                  </TableCell>
                  <TableCell>
                    <NumberInput
                      value={row.dolarVenta}
                      disabled={row.alreadyImported}
                      onChange={(v) => updateRow(i, { dolarVenta: v })}
                    />
                  </TableCell>
                  <TableCell>
                    <NumberInput value={row.insumos}
                      disabled={row.alreadyImported} onChange={(v) => updateCost(i, { insumos: v })} />
                  </TableCell>
                  <TableCell>
                    <NumberInput
                      value={row.manoDeObra}
                      disabled={row.alreadyImported}
                      onChange={(v) => updateCost(i, { manoDeObra: v })}
                    />
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm font-medium">
                    {formatArs(row.total)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <div className="flex gap-2">
        <Button variant="outline" onClick={onBack} disabled={loading}>
          Volver a Stock
        </Button>
        <Button onClick={onConfirm} disabled={loading || missingDates.length > 0} size="lg">
          {loading ? "Importando..." : "Confirmar e importar todo"}
        </Button>
      </div>
    </div>
  );
}
