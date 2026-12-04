import { listArticles } from "@/lib/services/stock";
import { listJobCities } from "@/lib/services/jobs";
import { getBlueRateForDate } from "@/lib/fx/get-blue-rate";
import { NewJobForm } from "@/components/jobs/new-job-form";
import { todayInArgentina } from "@/lib/dates";
import { listAccounts } from "@/lib/services/finance";

export default async function NuevoTrabajoPage() {
  const today = todayInArgentina();
  const [articles, accounts, cities, blue] = await Promise.all([
    listArticles(),
    listAccounts(),
    listJobCities(),
    getBlueRateForDate(today),
  ]);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <h1 className="text-2xl font-semibold">Nuevo trabajo</h1>
      <NewJobForm
        articles={articles.map((a) => ({
          id: a.id,
          name: a.name,
          stock_actual: Number(a.stock_actual),
          last_cost_amount: a.last_cost_amount === null ? null : Number(a.last_cost_amount),
          last_cost_currency: a.last_cost_currency,
        }))}
        accounts={accounts.map((a) => ({ id: a.id, name: a.name, currency: a.currency }))}
        cities={cities}
        defaultDate={today}
        defaultDolarCompra={blue?.compra ?? null}
        defaultDolarVenta={blue?.venta ?? null}
      />
    </div>
  );
}
