import { notFound } from "next/navigation";
import Link from "next/link";
import { getArticle, getPriceHistory, listCategories, listMovements } from "@/lib/services/stock";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PriceHistoryChart } from "@/components/stock/price-history-chart";
import { RegisterPurchaseDialog } from "@/components/stock/register-purchase-dialog";
import { AdjustStockDialog } from "@/components/stock/adjust-stock-dialog";
import { OnlineSaleSection } from "@/components/stock/online-sale-section";
import { effectiveMargin } from "@/lib/pricing/auto-price";
import { EditArticleDialog } from "@/components/stock/edit-article-dialog";
import { DeleteArticleDialog } from "@/components/stock/delete-article-dialog";
import { listWcCategories } from "@/lib/woocommerce/categories";

const MOVEMENT_LABELS: Record<string, string> = {
  purchase: "Compra",
  sale: "Venta",
  job_consumption: "Consumo en trabajo",
  adjustment: "Ajuste",
  return: "Devolución",
};

export default async function ArticuloDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const article = await getArticle(id);
  if (!article) notFound();

  const [history, movements, categories, wcCategories] = await Promise.all([
    getPriceHistory(id),
    listMovements(id),
    listCategories(),
    listWcCategories().catch(() => []),
  ]);

  const isLow = article.stock_actual <= article.stock_minimo;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/stock" className="text-sm text-muted-foreground hover:underline">
          ← Volver a Stock
        </Link>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{article.name}</h1>
          <p className="text-sm text-muted-foreground">
            {article.sku && `SKU ${article.sku} · `}
            {article.category?.name ?? "Sin categoría"}
          </p>
        </div>
        {article.is_active && (
          <div className="flex flex-wrap gap-2">
            <EditArticleDialog
              article={{
                id: article.id,
                name: article.name,
                sku: article.sku,
                category_id: article.category_id,
                stock_minimo: article.stock_minimo,
              }}
              categories={categories.map((c) => ({ id: c.id, name: c.name }))}
            />
            <AdjustStockDialog articleId={article.id} />
            <RegisterPurchaseDialog articleId={article.id} />
            <DeleteArticleDialog
              articleId={article.id}
              articleName={article.name}
              publishedOnline={article.woocommerce_product_id !== null}
            />
          </div>
        )}
      </div>

      {!article.is_active && (
        <p className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
          Este artículo está borrado: no aparece en Stock. Se muestra solo para consultar su
          historial.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Stock actual</p>
            <div className="flex items-center gap-2 pt-1">
              <span className="text-2xl font-semibold">
                {article.stock_actual}
              </span>
              {isLow && <Badge variant="destructive">Bajo mínimo</Badge>}
            </div>
            <p className="text-xs text-muted-foreground">Mínimo: {article.stock_minimo}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Último costo</p>
            <p className="pt-1 text-2xl font-semibold">
              {article.last_cost_amount
                ? `${article.last_cost_currency} ${article.last_cost_amount.toLocaleString("es-AR")}`
                : "—"}
            </p>
            {article.last_cost_usd && (
              <p className="text-xs text-muted-foreground">
                ≈ USD {article.last_cost_usd.toFixed(2)}
              </p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <p className="text-sm text-muted-foreground">Compras registradas</p>
            <p className="pt-1 text-2xl font-semibold">{history.length}</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Evolución del precio de compra</CardTitle>
        </CardHeader>
        <CardContent>
          <PriceHistoryChart rows={history} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Historial de movimientos</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead className="text-right">Cantidad</TableHead>
                <TableHead className="text-right">Precio unit.</TableHead>
                <TableHead>Nota</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {movements.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                    Sin movimientos todavía.
                  </TableCell>
                </TableRow>
              )}
              {movements.map((m) => (
                <TableRow key={m.id}>
                  <TableCell>{new Date(m.movement_date).toLocaleDateString("es-AR")}</TableCell>
                  <TableCell>{MOVEMENT_LABELS[m.type] ?? m.type}</TableCell>
                  <TableCell
                    className={`text-right ${
                      m.quantity_delta < 0 ? "text-destructive" : "text-emerald-600"
                    }`}
                  >
                    {m.quantity_delta > 0 ? "+" : ""}
                    {m.quantity_delta}
                  </TableCell>
                  <TableCell className="text-right">
                    {m.unit_price ? `${m.currency} ${m.unit_price}` : "—"}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{m.note ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <OnlineSaleSection
        article={article}
        categories={wcCategories}
        autoMargin={effectiveMargin(article.margin_pct, article.category?.margin_pct ?? null)}
      />
    </div>
  );
}
