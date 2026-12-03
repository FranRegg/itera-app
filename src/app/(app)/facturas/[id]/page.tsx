import { DeleteDraftInvoiceDialog } from "@/components/facturas/delete-draft-invoice-dialog";
import { notFound } from "next/navigation";
import { getInvoiceWithItems } from "@/lib/services/invoices";
import { listArticles } from "@/lib/services/stock";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableHeader, TableRow, TableHead } from "@/components/ui/table";
import { InvoiceItemRow } from "@/components/facturas/invoice-item-row";
import { RetryExtractionForm } from "@/components/facturas/retry-extraction-form";
import { InvoiceSyncWatcher } from "@/components/facturas/invoice-sync-watcher";
import { confirmInvoiceAction, updateInvoiceAction } from "../actions";

export default async function FacturaDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const invoice = await getInvoiceWithItems(id);
  if (!invoice) notFound();

  const articles = await listArticles();
  const isConfirmed = invoice.status === "confirmed";
  const hasItems = invoice.items.length > 0;

  return (
    <div className="space-y-6">
      <InvoiceSyncWatcher hasItems={hasItems} isConfirmed={isConfirmed} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Factura</h1>
        <div className="flex items-center gap-2">
          <Badge variant={isConfirmed ? "default" : "secondary"}>
            {isConfirmed ? "Confirmada" : "Borrador"}
          </Badge>
          {!isConfirmed && <DeleteDraftInvoiceDialog invoiceId={invoice.id} />}
        </div>
      </div>

      {!hasItems && !isConfirmed && (
        <Card>
          <CardContent className="flex items-center justify-between pt-6">
            <p className="text-sm text-destructive">
              No se pudieron extraer ítems de este archivo todavía.
            </p>
            <RetryExtractionForm invoiceId={invoice.id} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Datos de la factura</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            action={updateInvoiceAction.bind(null, invoice.id)}
            className="grid grid-cols-2 gap-4 sm:grid-cols-4"
          >
            <div className="space-y-2">
              <Label htmlFor="invoice_date">Fecha</Label>
              <Input
                id="invoice_date"
                name="invoice_date"
                type="date"
                defaultValue={invoice.invoice_date}
                disabled={isConfirmed}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="currency">Moneda</Label>
              <select
                id="currency"
                name="currency"
                defaultValue={invoice.currency}
                disabled={isConfirmed}
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
              >
                <option value="ARS">ARS</option>
                <option value="USD">USD</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="exchange_rate">Cotización</Label>
              <Input
                id="exchange_rate"
                name="exchange_rate"
                type="number"
                step="0.01"
                defaultValue={invoice.exchange_rate}
                disabled={isConfirmed}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="supplier_name">Proveedor (opcional)</Label>
              <Input
                id="supplier_name"
                name="supplier_name"
                defaultValue={invoice.supplier_name ?? ""}
                disabled={isConfirmed}
              />
            </div>
            {!isConfirmed && (
              <Button type="submit" variant="outline" className="col-span-2 sm:col-span-4">
                Guardar datos de factura
              </Button>
            )}
          </form>
        </CardContent>
      </Card>

      {hasItems && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Ítems detectados</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Descripción</TableHead>
                  <TableHead>Cantidad</TableHead>
                  <TableHead>Precio unit.</TableHead>
                  <TableHead>Acción</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoice.items.map((item) => (
                  <InvoiceItemRow
                    key={item.id}
                    invoiceId={invoice.id}
                    item={item}
                    articles={articles}
                    disabled={isConfirmed}
                  />
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {hasItems && !isConfirmed && (
        <form action={confirmInvoiceAction.bind(null, invoice.id)}>
          <Button type="submit" size="lg">
            Confirmar factura
          </Button>
        </form>
      )}
    </div>
  );
}
