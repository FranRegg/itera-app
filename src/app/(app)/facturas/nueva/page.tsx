import { UploadInvoiceForm } from "@/components/facturas/upload-invoice-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function NuevaFacturaPage() {
  return (
    <div className="mx-auto max-w-lg">
      <Card>
        <CardHeader>
          <CardTitle>Nueva factura</CardTitle>
          <p className="text-sm text-muted-foreground">
            Sacale una foto a la factura/remito, o subí el PDF que te mandó el proveedor.
          </p>
        </CardHeader>
        <CardContent>
          <UploadInvoiceForm />
        </CardContent>
      </Card>
    </div>
  );
}
