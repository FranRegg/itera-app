import { notFound } from "next/navigation";
import { getJob, listJobCities } from "@/lib/services/jobs";
import { listArticles } from "@/lib/services/stock";
import { listAccounts } from "@/lib/services/finance";
import { NewJobForm } from "@/components/jobs/new-job-form";
import { jobToFormInput, stockForEdit } from "@/lib/jobs/job-edit";
import { todayInArgentina } from "@/lib/dates";
import { sheetFormFromJob } from "@/lib/jobs/job-sheet";

function num(value: unknown): number | null {
  return value === null || value === undefined ? null : Number(value);
}

export default async function EditarTrabajoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [job, articles, accounts, cities] = await Promise.all([
    getJob(id),
    listArticles(),
    listAccounts(),
    listJobCities(),
  ]);
  if (!job) notFound();

  const parts = job.parts.map((p) => ({
    article_id: p.article_id,
    quantity: Number(p.quantity),
    unit_cost: num(p.unit_cost),
    unit_cost_currency: p.unit_cost_currency,
  }));
  const initial = jobToFormInput({
    job_date: job.job_date,
    description: job.description,
    client_name: job.client_name,
    city: job.city,
    notes: job.notes,
    dolar_compra_rate: num(job.dolar_compra_rate),
    dolar_venta_rate: num(job.dolar_venta_rate),
    total_charged: Number(job.total_charged),
    labor_price: Number(job.labor_price),
    historical_materials_cost: num(job.historical_materials_cost),
    labor_is_manual: job.labor_is_manual,
    parts,
    costs: job.costs.map((c) => ({
      description: c.description,
      amount: Number(c.amount),
      currency: c.currency ?? "ARS",
    })),
  });

  const pickerArticles = stockForEdit(
    articles.map((a) => ({
      id: a.id,
      name: a.name,
      stock_actual: Number(a.stock_actual),
      last_cost_amount: num(a.last_cost_amount),
      last_cost_currency: a.last_cost_currency,
    })),
    parts
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <h1 className="text-2xl font-semibold">Editar trabajo</h1>
      <NewJobForm
        articles={pickerArticles}
        accounts={accounts.map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
        cities={cities}
        defaultDate={todayInArgentina()}
        defaultDolarCompra={null}
        defaultDolarVenta={null}
        edit={{
          jobId: job.id,
          fixedTotal: Number(job.total_charged),
          status: job.status,
          agreedPrice: num(job.agreed_price),
          agreedPriceCurrency: job.agreed_price_currency ?? "ARS",
          sheet: sheetFormFromJob(job),
          initial,
        }}
      />
    </div>
  );
}
