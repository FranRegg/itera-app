import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import Link from "next/link";
import { listArticles, listCategories } from "@/lib/services/stock";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent } from "@/components/ui/card";

export default async function StockPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; bajo?: string }>;
}) {
  const { q, bajo } = await searchParams;
  const [articles, categories] = await Promise.all([
    listArticles({ search: q, onlyLowStock: bajo === "1" }),
    listCategories(),
  ]);

  const categoryName = (id: string | null) =>
    categories.find((c) => c.id === id)?.name ?? "Sin categoría";

  const lowStockCount = articles.filter((a) => a.stock_actual <= a.stock_minimo).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stock"
        actions={
          <Button asChild>
            <Link href="/stock/nuevo">+ Nuevo artículo</Link>
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Artículos activos" value={String(articles.length)} tone="blue" />
        <StatCard
          label="Con stock bajo"
          value={String(lowStockCount)}
          tone={lowStockCount > 0 ? "red" : "slate"}
        />
      </div>

      <Card>
        <CardContent className="pt-6">
          <form className="flex flex-wrap gap-3" method="get">
            <input
              name="q"
              placeholder="Buscar por nombre..."
              defaultValue={q}
              className="h-9 w-full max-w-sm rounded-md border border-input bg-transparent px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="bajo"
                value="1"
                defaultChecked={bajo === "1"}
              />
              Solo stock bajo
            </label>
            <Button type="submit" variant="secondary" size="sm">
              Filtrar
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Artículo</TableHead>
                <TableHead>Categoría</TableHead>
                <TableHead className="text-right">Stock</TableHead>
                <TableHead className="text-right">Mínimo</TableHead>
                <TableHead className="text-right">Último costo</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {articles.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                    No hay artículos para mostrar.
                  </TableCell>
                </TableRow>
              )}
              {articles.map((article) => {
                const isLow = article.stock_actual <= article.stock_minimo;
                return (
                  <TableRow key={article.id}>
                    <TableCell>
                      <Link href={`/stock/${article.id}`} className="font-medium hover:underline">
                        {article.name}
                      </Link>
                      {article.sku && (
                        <div className="text-xs text-muted-foreground">{article.sku}</div>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {categoryName(article.category_id)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Badge variant={isLow ? "destructive" : "secondary"}>
                        {article.stock_actual} {article.unit}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">
                      {article.stock_minimo}
                    </TableCell>
                    <TableCell className="text-right">
                      {article.last_cost_amount
                        ? `${article.last_cost_currency} ${article.last_cost_amount.toLocaleString(
                            "es-AR"
                          )}`
                        : "—"}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
