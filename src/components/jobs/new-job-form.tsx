"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { computeJobTotals, costLineArs, partLineArs } from "@/lib/jobs/job-totals";
import {
  validateJobInput,
  type JobCostInput,
  type JobFormInput,
  type JobPartInput,
} from "@/lib/jobs/job-input";
import { paymentsTotalArs, type JobPaymentInput } from "@/lib/jobs/job-payments";
import { blurOnWheel } from "@/lib/blur-on-wheel";
import { createJobAction, getBlueRateAction, updateJobAction } from "@/app/(app)/trabajos/actions";
import { JobSheetFields } from "@/components/jobs/job-sheet-fields";
import { sheetFormFromJob, validateJobSheet, type JobSheetForm } from "@/lib/jobs/job-sheet";
import type { JobFormInitial } from "@/lib/jobs/job-edit";
import { JOB_STATUSES, jobPending, jobStatusLabel } from "@/lib/jobs/job-status";
import type { Currency, JobStatus } from "@/lib/supabase/types";

export type PickerArticle = {
  id: string;
  name: string;
  stock_actual: number;
  last_cost_amount: number | null;
  last_cost_currency: Currency | null;
};

export type PaymentAccountOption = { id: string; name: string; currency: Currency };

type PartRow = JobPartInput & { key: number };
type CostRow = JobCostInput & { key: number };
type PaymentRow = JobPaymentInput & { key: number };

const ars = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

function toNumber(value: string): number | null {
  return value.trim() === "" ? null : Number(value);
}

const selectClass =
  "h-9 rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function NewJobForm({
  articles,
  accounts,
  cities,
  defaultDate,
  defaultDolarCompra,
  defaultDolarVenta,
  edit,
}: {
  articles: PickerArticle[];
  accounts: PaymentAccountOption[];
  cities: string[];
  defaultDate: string;
  defaultDolarCompra: number | null;
  defaultDolarVenta: number | null;
  /** Modo edición: valores iniciales y total cobrado fijo (los cobros se manejan en la ficha). */
  edit?: {
    jobId: string;
    fixedTotal: number;
    status: JobStatus;
    agreedPrice: number | null;
    agreedPriceCurrency: Currency;
    initial: JobFormInitial;
    sheet: JobSheetForm;
  };
}) {
  const init = edit?.initial;
  const [jobDate, setJobDate] = useState(init?.jobDate ?? defaultDate);
  const [description, setDescription] = useState(init?.description ?? "");
  const [clientName, setClientName] = useState(init?.clientName ?? "");
  const [city, setCity] = useState(init?.city ?? "");
  const [notes, setNotes] = useState(init?.notes ?? "");
  const [status, setStatus] = useState<JobStatus>(edit?.status ?? "in_progress");
  const [sheet, setSheet] = useState<JobSheetForm>(edit?.sheet ?? sheetFormFromJob(null));
  const [agreedPrice, setAgreedPrice] = useState<number | null>(edit?.agreedPrice ?? null);
  const [agreedPriceCurrency, setAgreedPriceCurrency] = useState<Currency>(
    edit?.agreedPriceCurrency ?? "ARS"
  );
  const [dolarCompra, setDolarCompra] = useState<number | null>(init ? init.dolarCompra : defaultDolarCompra);
  const [dolarVenta, setDolarVenta] = useState<number | null>(init ? init.dolarVenta : defaultDolarVenta);
  const [rateNote, setRateNote] = useState<string | null>(
    !init && defaultDolarCompra !== null ? "Dólar blue de hoy" : null
  );
  const rateRequest = useRef(0);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [manualLabor, setManualLabor] = useState<number | null>(init?.manualLabor ?? null);
  const [parts, setParts] = useState<PartRow[]>(() =>
    (init?.parts ?? []).map((p, i) => ({ ...p, key: i + 1 }))
  );
  const [costs, setCosts] = useState<CostRow[]>(() =>
    (init?.costs ?? []).map((c, i) => ({ ...c, currency: c.currency ?? "ARS", key: 1000 + i }))
  );
  const [search, setSearch] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  // Las claves nuevas arrancan después de las de las filas iniciales.
  const keySeq = useRef(2000);

  const articleById = useMemo(() => new Map(articles.map((a) => [a.id, a])), [articles]);
  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return articles.filter((a) => a.name.toLowerCase().includes(q)).slice(0, 8);
  }, [articles, search]);

  const currencyOf = (accountId: string) => accounts.find((a) => a.id === accountId)?.currency;
  // En un cobro en USD sin cotización propia se usa el dólar compra del trabajo.
  // Con precio en USD, un cobro en pesos se pasa a USD con el blue venta (por defecto, el del trabajo).
  const agreedInUsd = agreedPrice !== null && agreedPriceCurrency === "USD";
  const paymentInputs: JobPaymentInput[] = payments.map((p) => ({
    accountId: p.accountId,
    amount: p.amount,
    rate: currencyOf(p.accountId) === "USD" ? (p.rate ?? dolarCompra) : null,
    usdRate: agreedInUsd && currencyOf(p.accountId) === "ARS" ? (p.usdRate ?? dolarVenta) : null,
  }));
  const pendingUsd = agreedInUsd
    ? jobPending(
        { agreed_price: agreedPrice, agreed_price_currency: "USD", total_charged: 0, dolar_venta_rate: dolarVenta },
        paymentInputs
          .filter((p) => p.amount !== null && currencyOf(p.accountId))
          .map((p) => ({
            amount: p.amount as number,
            currency: currencyOf(p.accountId) as Currency,
            usd_rate: p.usdRate ?? null,
          }))
      )
    : null;
  const total = edit ? edit.fixedTotal : paymentsTotalArs(paymentInputs, accounts);
  const totals = computeJobTotals({ parts, costs, dolarVenta, total, manualLabor });

  // Cuánto se usa de cada artículo sumando todas las líneas, para el aviso de stock.
  const usedByArticle = new Map<string, number>();
  for (const p of parts) {
    usedByArticle.set(p.articleId, (usedByArticle.get(p.articleId) ?? 0) + (p.quantity || 0));
  }

  /** Al cambiar la fecha se trae el dólar blue de ese día (la última respuesta gana). */
  function changeDate(date: string) {
    setJobDate(date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const request = ++rateRequest.current;
    setRateNote("Buscando dólar blue…");
    getBlueRateAction(date)
      .then((rate) => {
        if (request !== rateRequest.current) return;
        if (!rate) {
          setRateNote("No se encontró el blue de esa fecha: cargalo a mano.");
          return;
        }
        setDolarCompra(rate.compra);
        setDolarVenta(rate.venta);
        const [y, m, d] = rate.date.split("-");
        setRateNote(rate.date === date ? "Dólar blue de esa fecha" : `Dólar blue del ${d}/${m}/${y} (último disponible)`);
      })
      .catch(() => {
        if (request === rateRequest.current) setRateNote("No se pudo traer el blue: cargalo a mano.");
      });
  }

  function nextKey() {
    keySeq.current += 1;
    return keySeq.current;
  }

  function addPart(article: PickerArticle) {
    setParts((prev) => [
      ...prev,
      {
        key: nextKey(),
        articleId: article.id,
        quantity: 1,
        unitCost: article.last_cost_amount,
        unitCostCurrency: article.last_cost_currency ?? "ARS",
      },
    ]);
    setSearch("");
  }

  function updatePart(key: number, patch: Partial<JobPartInput>) {
    setParts((prev) => prev.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  }

  function updateCost(key: number, patch: Partial<JobCostInput>) {
    setCosts((prev) => prev.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  }

  function updatePayment(key: number, patch: Partial<JobPaymentInput>) {
    setPayments((prev) => prev.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  }

  function buildInput(): JobFormInput {
    return {
      jobDate,
      description,
      clientName,
      city,
      notes,
      dolarCompra,
      dolarVenta,
      manualLabor,
      parts: parts.map((p) => ({
        articleId: p.articleId,
        quantity: p.quantity,
        unitCost: p.unitCost,
        unitCostCurrency: p.unitCostCurrency,
      })),
      costs: costs.map((c) => ({ description: c.description, amount: c.amount, currency: c.currency })),
      payments: paymentInputs,
      status,
      agreedPrice,
      agreedPriceCurrency,
    };
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const input = buildInput();
    const check = validateJobInput(input, accounts, edit ? { fixedTotal: edit.fixedTotal } : undefined);
    const sheetCheck = validateJobSheet(sheet);
    if (!check.ok || !sheetCheck.ok) {
      setErrors([...(check.ok ? [] : check.errors), ...(sheetCheck.ok ? [] : sheetCheck.errors)]);
      return;
    }
    setErrors([]);
    startTransition(async () => {
      const result = edit
        ? await updateJobAction(edit.jobId, input, sheet)
        : await createJobAction(input, sheet);
      if (result?.errors.length) setErrors(result.errors);
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Datos</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="job_date">Fecha</Label>
            <Input
              id="job_date"
              type="date"
              value={jobDate}
              onChange={(e) => changeDate(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="client_name">Cliente</Label>
            <Input
              id="client_name"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
            />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="description">Trabajo</Label>
            <Input
              id="description"
              placeholder="Cambio de módulo iPhone 13"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="city">Ciudad</Label>
            <Input
              id="city"
              list="job-cities"
              value={city}
              onChange={(e) => setCity(e.target.value)}
            />
            <datalist id="job-cities">
              {cities.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="dolar_compra">Dólar compra</Label>
              <Input
                id="dolar_compra"
                type="number"
                step="any"
                onWheel={blurOnWheel}
                value={dolarCompra ?? ""}
                onChange={(e) => setDolarCompra(toNumber(e.target.value))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="dolar_venta">Dólar venta</Label>
              <Input
                id="dolar_venta"
                type="number"
                step="any"
                onWheel={blurOnWheel}
                value={dolarVenta ?? ""}
                onChange={(e) => setDolarVenta(toNumber(e.target.value))}
              />
            </div>
            {rateNote && <p className="col-span-2 -mt-2 text-xs text-muted-foreground">{rateNote}</p>}
          </div>
          {!edit && (
            <>
            <div className="space-y-2">
              <Label htmlFor="status">Estado</Label>
              <select
                id="status"
                className={`${selectClass} w-full`}
                value={status}
                onChange={(e) => setStatus(e.target.value as JobStatus)}
              >
                {JOB_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {jobStatusLabel(s)}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="agreed_price">Precio acordado (opcional)</Label>
              <div className="flex gap-1">
                <select
                  aria-label="Moneda del precio acordado"
                  className={selectClass}
                  value={agreedPriceCurrency}
                  onChange={(e) => setAgreedPriceCurrency(e.target.value as Currency)}
                >
                  <option value="ARS">ARS</option>
                  <option value="USD">USD</option>
                </select>
                <Input
                  id="agreed_price"
                  type="number"
                  min="0"
                  step="any"
                  onWheel={blurOnWheel}
                  value={agreedPrice ?? ""}
                  onChange={(e) => setAgreedPrice(toNumber(e.target.value))}
                />
              </div>
              {agreedPriceCurrency === "USD" && agreedPrice !== null && (
                <p className="text-xs text-muted-foreground">
                  {dolarVenta && dolarVenta > 0
                    ? `≈ ${ars.format(agreedPrice * dolarVenta)} al dólar venta`
                    : "Cargá el dólar venta para pasarlo a pesos."}
                </p>
              )}
            </div>
            </>
          )}
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="notes">Observaciones</Label>
            <textarea
              id="notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
        </CardContent>
      </Card>

      <JobSheetFields value={sheet} onChange={setSheet} showWarranty={edit?.status === "delivered"} />

      <Card>
        <CardHeader>
          <CardTitle>Repuestos de stock</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {parts.map((part) => {
            const article = articleById.get(part.articleId);
            const remaining = (article?.stock_actual ?? 0) - (usedByArticle.get(part.articleId) ?? 0);
            const lineArs = partLineArs(part, dolarVenta);
            return (
              <div key={part.key} className="flex flex-wrap items-end gap-3 border-b pb-3">
                <div className="min-w-48 flex-1">
                  <div className="text-sm font-medium">{article?.name ?? "Artículo"}</div>
                  <div className="text-xs text-muted-foreground">
                    Stock: {article?.stock_actual ?? 0}
                    {part.unitCost === null && " · sin costo cargado"}
                  </div>
                  {remaining < 0 && (
                    <div className="text-xs text-destructive">
                      Stock insuficiente: quedaría en {remaining}
                    </div>
                  )}
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Cant.</Label>
                  <Input
                    type="number"
                    min="0"
                    step="any"
                    className="w-20"
                    onWheel={blurOnWheel}
                    value={Number.isFinite(part.quantity) ? part.quantity : ""}
                    onChange={(e) => updatePart(part.key, { quantity: Number(e.target.value) })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Costo unit.</Label>
                  <div className="flex gap-1">
                    <select
                      className={selectClass}
                      value={part.unitCostCurrency}
                      onChange={(e) =>
                        updatePart(part.key, { unitCostCurrency: e.target.value as Currency })
                      }
                    >
                      <option value="ARS">ARS</option>
                      <option value="USD">USD</option>
                    </select>
                    <Input
                      type="number"
                      min="0"
                      step="any"
                      className="w-28"
                      onWheel={blurOnWheel}
                      value={part.unitCost ?? ""}
                      onChange={(e) => updatePart(part.key, { unitCost: toNumber(e.target.value) })}
                    />
                  </div>
                </div>
                <div className="w-28 text-right text-sm">
                  {lineArs === null ? "falta dólar" : ars.format(lineArs)}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setParts((prev) => prev.filter((p) => p.key !== part.key))}
                >
                  Quitar
                </Button>
              </div>
            );
          })}

          <div className="space-y-2">
            <Input
              placeholder="Buscar artículo para agregar..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {matches.length > 0 && (
              <ul className="divide-y rounded-md border">
                {matches.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      className="flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-muted"
                      onClick={() => addPart(a)}
                    >
                      <span>{a.name}</span>
                      <span className="text-muted-foreground">Stock: {a.stock_actual}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {search.trim() && matches.length === 0 && (
              <p className="text-sm text-muted-foreground">Ningún artículo coincide.</p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Costos externos</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Tercerizados y compras del día que no están en stock. No tocan el stock.
          </p>
          {costs.map((cost) => {
            const costArs = costLineArs(cost, dolarVenta);
            return (
            <div key={cost.key} className="flex flex-wrap items-center gap-3">
              <Input
                className="min-w-48 flex-1"
                placeholder="Tercerizado: cambio de placa (Juan)"
                value={cost.description}
                onChange={(e) => updateCost(cost.key, { description: e.target.value })}
              />
              <div className="flex gap-1">
                <select
                  className={selectClass}
                  value={cost.currency}
                  onChange={(e) => updateCost(cost.key, { currency: e.target.value as Currency })}
                >
                  <option value="ARS">ARS</option>
                  <option value="USD">USD</option>
                </select>
                <Input
                  type="number"
                  min="0"
                  step="any"
                  className="w-32"
                  placeholder="Monto"
                  onWheel={blurOnWheel}
                  value={cost.amount ?? ""}
                  onChange={(e) => updateCost(cost.key, { amount: toNumber(e.target.value) })}
                />
              </div>
              {cost.currency === "USD" && (
                <div className="w-28 text-right text-sm">
                  {costArs === null ? "falta dólar" : ars.format(costArs)}
                </div>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setCosts((prev) => prev.filter((c) => c.key !== cost.key))}
              >
                Quitar
              </Button>
            </div>
            );
          })}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() =>
              setCosts((prev) => [
                ...prev,
                { key: nextKey(), description: "", amount: null, currency: "ARS" },
              ])
            }
          >
            + Agregar costo externo
          </Button>
        </CardContent>
      </Card>

      {!edit && (
        <Card>
          <CardHeader>
            <CardTitle>Cobros</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {accounts.length === 0 && (
              <p className="text-sm text-destructive">
                No hay cuentas cargadas: falta aplicar la migración de Finanzas.
              </p>
            )}
            {payments.length === 0 && (
              <p className="text-sm text-muted-foreground">
                Sin cobros por ahora: se pueden agregar después desde la ficha del trabajo.
              </p>
            )}
            {payments.map((payment) => {
              const currency = currencyOf(payment.accountId);
              return (
                <div key={payment.key} className="flex flex-wrap items-end gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Cuenta</Label>
                    <select
                      className={selectClass}
                      value={payment.accountId}
                      onChange={(e) => updatePayment(payment.key, { accountId: e.target.value })}
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Monto ({currency ?? "—"})</Label>
                    <Input
                      type="number"
                      min="0"
                      step="any"
                      className="w-32"
                      onWheel={blurOnWheel}
                      value={payment.amount ?? ""}
                      onChange={(e) => updatePayment(payment.key, { amount: toNumber(e.target.value) })}
                    />
                  </div>
                  {currency === "ARS" && agreedInUsd && (
                    <div className="space-y-1">
                      <Label className="text-xs">Blue venta</Label>
                      <Input
                        type="number"
                        min="0"
                        step="any"
                        className="w-28"
                        onWheel={blurOnWheel}
                        value={payment.usdRate ?? dolarVenta ?? ""}
                        onChange={(e) => updatePayment(payment.key, { usdRate: toNumber(e.target.value) })}
                      />
                    </div>
                  )}
                  {currency === "ARS" && agreedInUsd && payment.amount && (payment.usdRate ?? dolarVenta) ? (
                    <div className="pb-2 text-xs text-muted-foreground">
                      = USD {(payment.amount / ((payment.usdRate ?? dolarVenta) as number)).toFixed(2)}
                    </div>
                  ) : null}
                  {currency === "USD" && (
                    <div className="space-y-1">
                      <Label className="text-xs">Cotización</Label>
                      <Input
                        type="number"
                        min="0"
                        step="any"
                        className="w-28"
                        onWheel={blurOnWheel}
                        value={payment.rate ?? dolarCompra ?? ""}
                        onChange={(e) => updatePayment(payment.key, { rate: toNumber(e.target.value) })}
                      />
                    </div>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setPayments((prev) => prev.filter((p) => p.key !== payment.key))}
                  >
                    Quitar
                  </Button>
                </div>
              );
            })}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() =>
                setPayments((prev) => [
                  ...prev,
                  { key: nextKey(), accountId: accounts[0]?.id ?? "", amount: null, rate: null },
                ])
              }
            >
              + Agregar cobro
            </Button>
            {agreedInUsd && (
              <p className="text-sm text-muted-foreground">
                {pendingUsd === null
                  ? "Cargá el blue venta de los cobros en pesos para saber cuánto falta."
                  : pendingUsd.amount > 0
                    ? `Falta cobrar USD ${pendingUsd.amount.toFixed(2)} de USD ${agreedPrice}.`
                    : `Cubre los USD ${agreedPrice} acordados.`}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Montos</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-2">
            <Label>Total cobrado</Label>
            <div className="flex h-9 items-center text-sm font-medium">{ars.format(total)}</div>
            {edit && (
              <p className="text-xs text-muted-foreground">Se cambia desde los cobros de la ficha.</p>
            )}
          </div>
          <div className="space-y-2">
            <Label>Insumos</Label>
            <div className="flex h-9 items-center text-sm font-medium">
              {ars.format(totals.insumos)}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="labor">Mano de obra ($)</Label>
            <div className="flex gap-2">
              <Input
                id="labor"
                type="number"
                step="any"
                onWheel={blurOnWheel}
                value={totals.manoDeObra}
                onChange={(e) => setManualLabor(toNumber(e.target.value))}
              />
              {manualLabor !== null && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setManualLabor(null)}
                >
                  Recalcular
                </Button>
              )}
            </div>
            {totals.manoDeObra < 0 && (
              <p className="text-xs text-destructive">Trabajo a pérdida</p>
            )}
          </div>
        </CardContent>
      </Card>

      {errors.length > 0 && (
        <ul className="space-y-1 rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
          {errors.map((err) => (
            <li key={err}>{err}</li>
          ))}
        </ul>
      )}

      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Guardando..." : edit ? "Guardar cambios" : "Guardar trabajo"}
        </Button>
        <Button type="button" variant="ghost" asChild>
          <Link href={edit ? `/trabajos/${edit.jobId}` : "/trabajos"}>Cancelar</Link>
        </Button>
      </div>
    </form>
  );
}
