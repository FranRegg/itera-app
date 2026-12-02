import Link from "next/link";
import { Fragment } from "react";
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
import { formatMoney } from "@/lib/finance/format";
import type { Priority, RecommendationResult } from "@/lib/recommendations/types";

const PRIORITY_LABEL: Record<Priority, string> = {
  urgente: "Urgente",
  conviene: "Conviene",
  puede_esperar: "Puede esperar",
};

const PRIORITY_VARIANT: Record<Priority, "destructive" | "default" | "secondary"> = {
  urgente: "destructive",
  conviene: "default",
  puede_esperar: "secondary",
};

export function RecommendationView({ result }: { result: RecommendationResult }) {
  const firstOutside = result.lines.findIndex((l) => !l.withinBudget);
  const totalWithin = result.lines
    .filter((l) => l.withinBudget)
    .reduce((sum, l) => sum + (l.costArs ?? 0), 0);

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="space-y-2 pt-6">
          <p className="whitespace-pre-line">{result.summary}</p>
          <p className="text-sm text-muted-foreground">
            Presupuesto (Efectivo pesos + Personal Pay): {formatMoney(result.budgetArs, "ARS")}
            {result.dolarVenta !== null && ` · Dólar venta ${result.dolarVenta}`}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Lista de compras</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Prioridad</TableHead>
                <TableHead>Artículo</TableHead>
                <TableHead className="text-right">Stock</TableHead>
                <TableHead className="text-right">Comprar</TableHead>
                <TableHead className="text-right">Costo estimado</TableHead>
                <TableHead>Motivo</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.lines.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="py-6 text-center text-muted-foreground">
                    No hace falta reponer nada por ahora.
                  </TableCell>
                </TableRow>
              )}
              {result.lines.map((line, i) => (
                <Fragment key={line.articleId}>
                  {i === firstOutside && (
                    <TableRow>
                      <TableCell colSpan={6} className="bg-muted text-center text-sm font-medium">
                        Hasta acá alcanza el presupuesto ({formatMoney(totalWithin, "ARS")}). Lo que
                        sigue no entra con la plata actual.
                      </TableCell>
                    </TableRow>
                  )}
                  <TableRow className={line.withinBudget ? "" : "text-muted-foreground"}>
                    <TableCell>
                      <Badge variant={PRIORITY_VARIANT[line.priority]}>
                        {PRIORITY_LABEL[line.priority]}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Link href={`/stock/${line.articleId}`} className="hover:underline">
                        {line.name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-right">{line.stock}</TableCell>
                    <TableCell className="text-right">{line.quantity}</TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {line.unitCost === null ? (
                        "Sin precio"
                      ) : (
                        <>
                          <div>{formatMoney(line.unitCost.amount * line.quantity, line.unitCost.currency)}</div>
                          {line.unitCost.currency === "USD" && line.costArs !== null && (
                            <div className="text-xs text-muted-foreground">
                              ≈ {formatMoney(line.costArs, "ARS")}
                            </div>
                          )}
                        </>
                      )}
                    </TableCell>
                    <TableCell className="text-sm">
                      {line.reason}
                      {line.storePrice && (
                        <div className="text-xs text-muted-foreground">
                          Hoy en la tienda: {formatMoney(line.storePrice.amount, line.storePrice.currency)} c/u
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                </Fragment>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {result.missing.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Se usan pero no hay en stock</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Repuesto</TableHead>
                  <TableHead className="text-right">Trabajos</TableHead>
                  <TableHead>Motivo</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.missing.map((m) => (
                  <TableRow key={m.description}>
                    <TableCell>{m.description}</TableCell>
                    <TableCell className="text-right">{m.jobs_count}</TableCell>
                    <TableCell className="text-sm">{m.reason}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {result.priceAlerts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Subieron de precio</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Artículo</TableHead>
                  <TableHead className="text-right">Compra anterior</TableHead>
                  <TableHead className="text-right">Última compra</TableHead>
                  <TableHead className="text-right">Suba</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.priceAlerts.map((a) => (
                  <TableRow key={a.articleId}>
                    <TableCell>
                      <Link href={`/stock/${a.articleId}`} className="hover:underline">
                        {a.name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-right">
                      {formatMoney(a.previous.amount, a.previous.currency)}
                    </TableCell>
                    <TableCell className="text-right">
                      {formatMoney(a.last.amount, a.last.currency)}
                    </TableCell>
                    <TableCell className="text-right font-medium text-destructive">
                      +{a.changePct}%
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
