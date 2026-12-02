import { listTrackedSources } from "@/lib/services/prices";
import { listArticles } from "@/lib/services/stock";
import { isCheckDue, priceIncreases, wasSeenInLastCheck } from "@/lib/prices/changes";
import { formatMoney } from "@/lib/finance/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AddSourceForm } from "@/components/prices/add-source-form";
import { PriceChecker } from "@/components/prices/price-checker";
import { ProductArticleSelect } from "@/components/prices/product-article-select";
import { DeleteSourceButton } from "@/components/prices/delete-source-button";

const dateTime = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Argentina/Buenos_Aires",
});

function host(url: string): string {
  return new URL(url).host.replace(/^www\./, "");
}

export default async function PreciosPage() {
  const [sources, articles] = await Promise.all([listTrackedSources(), listArticles()]);
  const articleOptions = articles.map((a) => ({ id: a.id, name: a.name }));
  const increases = priceIncreases(sources.flatMap((s) => s.products));
  const lastChecks = sources.map((s) => s.last_checked_at);
  const lastCheck = lastChecks.filter((c): c is string => c !== null).sort().at(-1) ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Precios de proveedores</h1>
          <p className="text-sm text-muted-foreground">
            {lastCheck ? `Última revisión: ${dateTime.format(new Date(lastCheck))}` : "Todavía no se revisó nada."}
          </p>
        </div>
        {sources.length > 0 && <PriceChecker autoStart={isCheckDue(lastChecks)} />}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Agregar link</CardTitle>
        </CardHeader>
        <CardContent>
          <AddSourceForm articles={articleOptions} />
        </CardContent>
      </Card>

      {increases.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Subieron de precio (últimos 7 días)</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Producto</TableHead>
                  <TableHead className="text-right">Antes</TableHead>
                  <TableHead className="text-right">Ahora</TableHead>
                  <TableHead className="text-right">Suba</TableHead>
                  <TableHead>Tu última compra</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {increases.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <a href={p.url} target="_blank" rel="noreferrer" className="hover:underline">
                        {p.name}
                      </a>
                      <div className="text-xs text-muted-foreground">{host(p.url)}</div>
                    </TableCell>
                    <TableCell className="text-right">{formatMoney(p.previous_price as number, p.currency)}</TableCell>
                    <TableCell className="text-right">{formatMoney(p.current_price, p.currency)}</TableCell>
                    <TableCell className="text-right font-medium text-destructive">+{p.changePct}%</TableCell>
                    <TableCell className="text-sm">
                      {p.article?.last_cost_amount != null && p.article.last_cost_currency
                        ? formatMoney(p.article.last_cost_amount, p.article.last_cost_currency)
                        : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {sources.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Pegá el link de un producto o de una búsqueda (por ejemplo en UnionTools) para empezar a seguir sus
          precios.
        </p>
      )}

      {sources.map((source) => (
        <Card key={source.id}>
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <CardTitle className="text-base">
                {source.kind === "product" ? "Producto" : "Tienda o búsqueda"} · {host(source.url)}
              </CardTitle>
              <a
                href={source.url}
                target="_blank"
                rel="noreferrer"
                className="block truncate text-xs text-muted-foreground hover:underline"
              >
                {source.url}
              </a>
              {source.last_error && <p className="mt-1 text-sm text-destructive">{source.last_error}</p>}
            </div>
            <DeleteSourceButton sourceId={source.id} />
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Producto</TableHead>
                  <TableHead className="text-right">Precio</TableHead>
                  <TableHead className="text-right">Variación</TableHead>
                  <TableHead>Artículo del stock</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {source.products.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="py-6 text-center text-muted-foreground">
                      Sin productos leídos.
                    </TableCell>
                  </TableRow>
                )}
                {source.products.map((p) => {
                  const seen = source.last_error !== null || wasSeenInLastCheck(p.last_seen_at, source.last_checked_at);
                  const variation =
                    p.previous_price !== null && p.previous_price > 0
                      ? Math.round(((p.current_price - p.previous_price) / p.previous_price) * 1000) / 10
                      : null;
                  return (
                    <TableRow key={p.id} className={seen ? "" : "text-muted-foreground"}>
                      <TableCell>
                        <a href={p.url} target="_blank" rel="noreferrer" className="hover:underline">
                          {p.name}
                        </a>
                        {!seen && <div className="text-xs">No apareció en la última revisión</div>}
                        {p.readings.length > 1 && (
                          <details className="text-xs text-muted-foreground">
                            <summary className="cursor-pointer">Historial</summary>
                            <ul className="mt-1 space-y-0.5">
                              {p.readings.map((r) => (
                                <li key={r.read_at}>
                                  {dateTime.format(new Date(r.read_at))}: {formatMoney(r.price, r.currency)}
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        {formatMoney(p.current_price, p.currency)}
                      </TableCell>
                      <TableCell
                        className={`text-right whitespace-nowrap ${
                          variation === null ? "" : variation > 0 ? "text-destructive" : "text-emerald-600"
                        }`}
                      >
                        {variation === null ? "—" : `${variation > 0 ? "+" : ""}${variation}%`}
                      </TableCell>
                      <TableCell>
                        <ProductArticleSelect productId={p.id} articleId={p.article_id} articles={articleOptions} />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
