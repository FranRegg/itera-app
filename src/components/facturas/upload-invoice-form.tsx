"use client";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useSyncStatus } from "@/components/layout/sync-status-context";
import { uploadInvoiceAction } from "@/app/(app)/facturas/actions";
import { shrinkImageField } from "@/lib/shrink-image";

export function UploadInvoiceForm() {
  const { setSyncing } = useSyncStatus();

  return (
    <form
      action={async (formData) => {
        // Más resolución que una foto de producto: Gemini tiene que leer el texto.
        await shrinkImageField(formData, "file", 2400);
        await uploadInvoiceAction(formData);
      }}
      onSubmit={() => setSyncing()} className="space-y-4">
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
  );
}
