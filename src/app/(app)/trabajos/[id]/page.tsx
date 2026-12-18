import Link from "next/link";
import { notFound } from "next/navigation";
import { getJob, jobPendingOf } from "@/lib/services/jobs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DeleteJobDialog } from "@/components/jobs/delete-job-dialog";
import { DeleteJobPaymentButton } from "@/components/jobs/delete-job-payment-button";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/finance/format";
import { listAccounts } from "@/lib/services/finance";
import { todayInArgentina } from "@/lib/dates";
import { JobStatusBadge } from "@/components/jobs/job-status-badge";
import { JobStatusControl } from "@/components/jobs/job-status-control";
import { AgreedPriceForm } from "@/components/jobs/agreed-price-form";
import { AddJobPaymentDialog } from "@/components/jobs/add-job-payment-dialog";
import { UnlockCode } from "@/components/jobs/unlock-code";
import { intakeLines, normalizeIntake } from "@/lib/jobs/intake";
import { PART_TYPE_LABELS } from "@/lib/jobs/warranty";
import { Printer } from "lucide-react";

const ars = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

function money(value: number | null): string {
  return value === null ? "—" : ars.format(Number(value));
}

function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export default async function TrabajoDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [job, accounts] = await Promise.all([getJob(id), listAccounts()]);
  if (!job) notFound();

  const partsCount = job.parts.reduce((sum, p) => sum + Number(p.quantity), 0);
  const agreedPrice = job.agreed_price === null ? null : Number(job.agreed_price);
  const agreedCurrency = job.agreed_price_currency ?? "ARS";
  const dolarCompra = job.dolar_compra_rate === null ? null : Number(job.dolar_compra_rate);
  const pending = jobPendingOf(job);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/trabajos" className="text-sm text-muted-foreground hover:underline">
            ← Trabajos
          </Link>
          <div className="text-sm font-medium text-primary">Trabajo N° {job.job_number}</div>
          <h1 className="text-2xl font-semibold">{job.description ?? "Trabajo"}</h1>
          <p className="text-sm text-muted-foreground">
            {formatDate(job.job_date)}
            {job.client_name && ` · ${job.client_name}`}
            {job.city && ` · ${job.city}`}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <JobStatusBadge status={job.status} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <a href={`/imprimir/trabajos/${job.id}/recepcion`} target="_blank" rel="noreferrer">
              <Printer />
              Imprimir recepción
            </a>
          </Button>
          {job.status === "delivered" && (
            <Button variant="outline" asChild>
              <a href={`/imprimir/trabajos/${job.id}/garantia`} target="_blank" rel="noreferrer">
                <Printer />
                Imprimir garantía
              </a>
            </Button>
          )}
          <Button variant="outline" asChild>
            <Link href={`/trabajos/${job.id}/editar`}>Editar</Link>
          </Button>
          <DeleteJobDialog
            jobId={job.id}
            description={job.description ?? "este trabajo"}
            partsCount={partsCount}
          />
        </div>
      </div>

      <JobStatusControl jobId={job.id} status={job.status} pending={pending} />

      {job.notes && <p className="text-sm">{job.notes}</p>}

      <Card>
        <CardHeader>
          <CardTitle>Equipo y recepción</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-x-8 gap-y-1.5 text-sm sm:grid-cols-2">
          {[
            ["Teléfono", job.client_phone],
            ["Equipo", [job.device_type, job.device_model].filter(Boolean).join(" ") || null],
            ["IMEI", job.imei],
            ["Repuesto", job.part_type ? PART_TYPE_LABELS[job.part_type] : null],
            ["Entregado", job.delivered_at ? formatDate(job.delivered_at) : null],
            ["Garantía hasta", job.warranty_until ? formatDate(job.warranty_until) : null],
            ...intakeLines(normalizeIntake(job.intake)).map((l) => [l.label, l.value]),
          ]
            .filter(([, v]) => v)
            .map(([label, value]) => (
              <div key={label as string} className="flex gap-2">
                <span className="text-muted-foreground">{label}:</span>
                <span>{value}</span>
              </div>
            ))}
          {job.unlock_code && (
            <div className="flex gap-2">
              <span className="text-muted-foreground">Código:</span>
              <UnlockCode code={job.unlock_code} />
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-6">
            <div className="text-sm text-muted-foreground">Precio acordado</div>
            <AgreedPriceForm
              jobId={job.id}
              agreedPrice={agreedPrice}
              currency={agreedCurrency}
              dolarVenta={job.dolar_venta_rate === null ? null : Number(job.dolar_venta_rate)}
            />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-sm text-muted-foreground">Cobrado</div>
            <div className="text-2xl font-semibold">{money(job.total_charged)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-sm text-muted-foreground">Falta cobrar</div>
            <div className={`text-2xl font-semibold ${pending?.amount ? "text-amber-700" : ""}`}>
              {pending === null ? "—" : formatMoney(pending.amount, pending.currency)}
            </div>
            {pending?.currency === "USD" && (
              <p className="text-xs text-muted-foreground">
                Los cobros en pesos se pasan a USD con el blue venta del día del pago.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardContent className="pt-6">
            <div className="text-sm text-muted-foreground">Insumos</div>
            <div className="text-2xl font-semibold">{money(job.historical_materials_cost)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-sm text-muted-foreground">Mano de obra</div>
            <div className="text-2xl font-semibold">{money(job.labor_price)}</div>
          </CardContent>
        </Card>
      </div>

      <p className="text-sm text-muted-foreground">
        Dólar compra {job.dolar_compra_rate ?? "—"} · Dólar venta {job.dolar_venta_rate ?? "—"}
      </p>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle>Cobros</CardTitle>
          <AddJobPaymentDialog
            jobId={job.id}
            accounts={accounts.map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
            defaultDate={todayInArgentina()}
            defaultRate={dolarCompra}
            pending={pending && pending.amount > 0 ? pending : null}
            agreedInUsd={agreedPrice !== null && agreedCurrency === "USD"}
          />
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Cuenta</TableHead>
                <TableHead className="text-right">Monto</TableHead>
                <TableHead className="text-right">Cotización</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {job.payments.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-6 text-center text-muted-foreground">
                    Sin cobros registrados en cuentas.
                  </TableCell>
                </TableRow>
              )}
              {job.payments.map((payment) => (
                <TableRow key={payment.id}>
                  <TableCell className="whitespace-nowrap text-sm">{formatDate(payment.tx_date)}</TableCell>
                  <TableCell>{payment.account?.name ?? "—"}</TableCell>
                  <TableCell className="text-right">
                    {formatMoney(Number(payment.amount), payment.currency)}
                  </TableCell>
                  <TableCell className="text-right">
                    {payment.currency === "USD"
                      ? payment.exchange_rate
                      : payment.usd_rate
                        ? `Blue ${payment.usd_rate} · ${formatMoney(Number(payment.amount) / Number(payment.usd_rate), "USD")}`
                        : "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <DeleteJobPaymentButton
                      transactionId={payment.id}
                      label={`${formatMoney(Number(payment.amount), payment.currency)} (${payment.account?.name ?? "cuenta"})`}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Repuestos de stock</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Artículo</TableHead>
                <TableHead className="text-right">Cantidad</TableHead>
                <TableHead className="text-right">Costo unitario</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {job.parts.length === 0 && (
                <TableRow>
                  <TableCell colSpan={3} className="py-6 text-center text-muted-foreground">
                    Sin repuestos de stock.
                  </TableCell>
                </TableRow>
              )}
              {job.parts.map((part) => (
                <TableRow key={part.id}>
                  <TableCell>
                    {part.article ? (
                      <Link href={`/stock/${part.article.id}`} className="hover:underline">
                        {part.article.name}
                      </Link>
                    ) : (
                      "Artículo borrado"
                    )}
                  </TableCell>
                  <TableCell className="text-right">{part.quantity}</TableCell>
                  <TableCell className="text-right">
                    {part.unit_cost === null
                      ? "—"
                      : `${part.unit_cost_currency ?? ""} ${part.unit_cost}`}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Costos externos</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Concepto</TableHead>
                <TableHead className="text-right">Monto</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {job.costs.length === 0 && (
                <TableRow>
                  <TableCell colSpan={2} className="py-6 text-center text-muted-foreground">
                    Sin costos externos.
                  </TableCell>
                </TableRow>
              )}
              {job.costs.map((cost) => (
                <TableRow key={cost.id}>
                  <TableCell>{cost.description}</TableCell>
                  <TableCell className="text-right">
                    {cost.currency === "USD" ? formatMoney(Number(cost.amount), "USD") : money(cost.amount)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
