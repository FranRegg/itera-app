import Link from "next/link";
import { listJobCities, listJobs, openJobsSummary } from "@/lib/services/jobs";
import { parseJobFilter, pendingBalance } from "@/lib/jobs/job-status";
import { JobStatusBadge } from "@/components/jobs/job-status-badge";
import { AutoSubmitSelect } from "@/components/jobs/auto-submit-select";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const ars = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

function money(value: number | null): string {
  return value === null ? "—" : ars.format(value);
}

function dollar(value: number | null): string {
  return value === null ? "—" : `$${value.toLocaleString("es-AR")}`;
}

function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export default async function TrabajosPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; ciudad?: string; estado?: string }>;
}) {
  const { q, ciudad, estado } = await searchParams;
  const status = parseJobFilter(estado);
  const [jobs, cities, summary] = await Promise.all([
    listJobs({ search: q, city: ciudad || undefined, status }),
    listJobCities(),
    openJobsSummary(),
  ]);

  const totalCharged = jobs.reduce((sum, j) => sum + Number(j.total_charged), 0);
  const totalLabor = jobs.reduce((sum, j) => sum + Number(j.labor_price), 0);
  const filtered = Boolean(q || ciudad || status !== "all");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Trabajos</h1>
          <p className="text-sm text-muted-foreground">
            {jobs.length} trabajos{filtered && " (filtrados)"} · Total cobrado {money(totalCharged)}
            {" · "}Mano de obra {money(totalLabor)}
          </p>
          <p className="text-sm">
            En reparación: <span className="font-medium">{summary.inProgress}</span>
            {" · "}Listos para retirar: <span className="font-medium">{summary.ready}</span>
            {summary.pendingArs > 0 && (
              <>
                {" · "}Falta cobrar:{" "}
                <span className="font-medium text-amber-700">{money(summary.pendingArs)}</span>
              </>
            )}
          </p>
        </div>
        <Button asChild>
          <Link href="/trabajos/nuevo">+ Nuevo trabajo</Link>
        </Button>
      </div>

      <Card>
        <CardContent className="pt-6">
          <form className="flex flex-wrap gap-3" method="get">
            <input
              name="q"
              placeholder="Buscar por trabajo, cliente u observación..."
              defaultValue={q}
              className="h-9 w-full max-w-sm rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <AutoSubmitSelect
              name="ciudad"
              defaultValue={ciudad ?? ""}
              className="h-9 rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Todas las ciudades</option>
              {cities.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </AutoSubmitSelect>
            <AutoSubmitSelect
              name="estado"
              defaultValue={estado ?? ""}
              className="h-9 rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Todos los estados</option>
              <option value="en-curso">En curso</option>
              <option value="entregados">Entregados</option>
            </AutoSubmitSelect>
            <Button type="submit" variant="secondary" size="sm">
              Buscar
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Trabajo</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>Ciudad</TableHead>
                <TableHead className="text-right">Dólar compra</TableHead>
                <TableHead className="text-right">Dólar venta</TableHead>
                <TableHead className="text-right">Insumos</TableHead>
                <TableHead className="text-right">Mano de obra</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {jobs.length === 0 && (
                <TableRow>
                  <TableCell colSpan={10}className="py-10 text-center text-muted-foreground">
                    {filtered
                      ? "No hay trabajos que coincidan con el filtro."
                      : "Todavía no hay trabajos. Cargá uno con \"Nuevo trabajo\" o importalos desde Importar Excel."}
                  </TableCell>
                </TableRow>
              )}
              {jobs.map((job) => (
                <TableRow key={job.id}>
                  <TableCell className="whitespace-nowrap text-sm">
                    {formatDate(job.job_date)}
                  </TableCell>
                  <TableCell className="max-w-md">
                    <Link href={`/trabajos/${job.id}`} className="font-medium hover:underline">
                      {job.description ?? "—"}
                    </Link>
                    {job.notes && (
                      <div className="text-xs whitespace-normal text-muted-foreground">
                        {job.notes}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <JobStatusBadge status={job.status} />
                  </TableCell>
                  <TableCell>{job.client_name ?? "—"}</TableCell>
                  <TableCell className="text-muted-foreground">{job.city ?? "—"}</TableCell>
                  <TableCell className="text-right text-muted-foreground">
                    {dollar(job.dolar_compra_rate)}
                  </TableCell>
                  <TableCell className="text-right text-muted-foreground">
                    {dollar(job.dolar_venta_rate)}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    {money(job.historical_materials_cost)}
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    {money(job.labor_price)}
                  </TableCell>
                  <TableCell className="text-right font-medium whitespace-nowrap">
                    {money(job.total_charged)}
                    {(() => {
                      const pending = pendingBalance(
                        job.agreed_price === null ? null : Number(job.agreed_price),
                        Number(job.total_charged)
                      );
                      return pending ? (
                        <div className="text-xs font-normal text-amber-700">Falta {money(pending)}</div>
                      ) : null;
                    })()}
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
