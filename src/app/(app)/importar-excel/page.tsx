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
import {
  confirmStockImportAction,
  confirmTrabajosImportAction,
  suggestClientNamesAction,
} from "./actions";

type Step = "upload" | "review-stock" | "review-trabajos" | "done";
type StockRow = StockImportRow & { markedSold: boolean };
type TrabajoRow = TrabajoImportRow & { clientName: string | null };

function sheetToRows(workbook: XLSX.WorkBook, name: string): unknown[][] {
  const sheet = workbook.Sheets[name];
  if (!sheet) throw new Error(`El archivo no tiene la solapa "${name}".`);
  return XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true }).slice(1);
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
  const [summary, setSummary] = useState<{ stock: number; trabajos: number } | null>(null);

  async function handleFile(file: File) {
    setLoading(true);
    setError(null);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: "array", cellDates: true });

      const parsedStock = parseStockSheet(sheetToRows(workbook, "Stock"));
      const parsedTrabajos = parseTrabajosSheet(sheetToRows(workbook, "Trabajos"));

      // Si Gemini falla no bloqueamos la importación: el cliente se carga a mano.
      let suggestions: (string | null)[] = [];
      try {
        suggestions = await suggestClientNamesAction(parsedTrabajos.map((r) => r.description));
      } catch (err) {
        console.error("[importar-excel] falló la sugerencia de clientes:", err);
        setError("No se pudieron sugerir nombres de cliente con IA; completalos a mano si querés.");
      }

      setStockRows(parsedStock.map((r) => ({ ...r, markedSold: r.suggestedSold })));
      setTrabajoRows(parsedTrabajos.map((r, i) => ({ ...r, clientName: suggestions[i] ?? null })));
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
      const stockResult = await confirmStockImportAction(stockRows);
      const trabajosResult = await confirmTrabajosImportAction(trabajoRows);
      setSummary({ stock: stockResult.created, trabajos: trabajosResult.inserted });
      setStep("done");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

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
        <h1 className="text-2xl font-semibold">Revisar Stock ({stockRows.length} filas)</h1>
        {errorBanner}
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Detalle</TableHead>
                  <TableHead>Cant.</TableHead>
                  <TableHead>Compra</TableHead>
                  <TableHead>Venta</TableHead>
                  <TableHead>Ya vendido</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {stockRows.map((row, i) => (
                  <TableRow key={i}>
                    <TableCell>
                      <Input
                        value={row.detail}
                        onChange={(e) => updateStock(i, { detail: e.target.value })}
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        className="w-20"
                        value={row.quantity}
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
      </CardContent>
    </Card>
  );
}

function TrabajosReviewStep({
  rows,
  setRows,
  loading,
  errorBanner,
  onBack,
  onConfirm,
}: {
  rows: TrabajoRow[];
  setRows: React.Dispatch<React.SetStateAction<TrabajoRow[]>>;
  loading: boolean;
  errorBanner: React.ReactNode;
  onBack: () => void;
  onConfirm: () => void;
}) {
  const updateRow = (i: number, patch: Partial<TrabajoRow>) =>
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Revisar Trabajos ({rows.length} filas)</h1>
      {errorBanner}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Trabajo</TableHead>
                <TableHead>Ciudad</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row, i) => (
                <TableRow key={i}>
                  <TableCell className="text-xs">{row.jobDate}</TableCell>
                  <TableCell>
                    <Input
                      value={row.description}
                      onChange={(e) => updateRow(i, { description: e.target.value })}
                    />
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{row.city}</TableCell>
                  <TableCell>
                    <Input
                      value={row.clientName ?? ""}
                      onChange={(e) => updateRow(i, { clientName: e.target.value || null })}
                    />
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{row.total}</TableCell>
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
        <Button onClick={onConfirm} disabled={loading} size="lg">
          {loading ? "Importando..." : "Confirmar e importar todo"}
        </Button>
      </div>
    </div>
  );
}
