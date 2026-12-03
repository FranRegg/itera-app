import { PageHeader } from "@/components/layout/page-header";
import Link from "next/link";
import { listInvoices } from "@/lib/services/invoices";
import { Badge } from "@/components/ui/badge";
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

export default async function FacturasPage() {
  const invoices = await listInvoices();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Facturas"
        actions={
          <Button asChild>
            <Link href="/facturas/nueva">+ Nueva factura</Link>
          </Button>
        }
      />

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha</TableHead>
                <TableHead>Proveedor</TableHead>
                <TableHead>Estado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.length === 0 && (
                <TableRow>
                  <TableCell colSpan={3} className="py-10 text-center text-muted-foreground">
                    No hay facturas todavía.
                  </TableCell>
                </TableRow>
              )}
              {invoices.map((invoice) => (
                <TableRow key={invoice.id}>
                  <TableCell>
                    <Link href={`/facturas/${invoice.id}`} className="font-medium text-foreground transition-colors hover:text-primary">
                      {new Date(invoice.invoice_date).toLocaleDateString("es-AR")}
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {invoice.supplier_name ?? "—"}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={
                        invoice.status === "confirmed"
                          ? "border-green-200 bg-green-50 text-green-700"
                          : "border-amber-200 bg-amber-50 text-amber-700"
                      }
                    >
                      {invoice.status === "confirmed" ? "Confirmada" : "Borrador"}
                    </Badge>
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
