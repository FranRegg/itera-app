import { listArticles } from "@/lib/services/stock";
import { listJobCities } from "@/lib/services/jobs";
import { getTodayExchangeRate } from "@/lib/fx/get-rate";
import { NewJobForm } from "@/components/jobs/new-job-form";
import { todayInArgentina } from "@/lib/dates";
import { listAccounts } from "@/lib/services/finance";

export default async function NuevoTrabajoPage() {
  const [articles, accounts, cities, rate] = await Promise.all([
    listArticles(),
    listAccounts(),
    listJobCities(),
    getTodayExchangeRate(),
  ]);
  // "fallback" es un valor de emergencia (1000), no una cotización real: mejor vacío.
  const hasRate = rate.source !== "fallback";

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
        defaultDate={todayInArgentina()}
        defaultDolarCompra={hasRate ? Number(rate.usd_ars_buy) : null}
        defaultDolarVenta={hasRate ? Number(rate.usd_ars_sell) : null}
      />
    </div>
  );
}
