import { uploadInvoiceAction } from "../actions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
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
          <form action={uploadInvoiceAction} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="file">Archivo</Label>
              <input
                id="file"
                name="file"
                type="file"
                accept="image/*,application/pdf"
                capture="environment"
                required
                className="block w-full text-sm"
              />
            </div>
            <Button type="submit" className="w-full">
              Subir y extraer con IA
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
