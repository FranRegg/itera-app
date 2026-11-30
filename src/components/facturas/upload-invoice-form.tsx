"use client";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useSyncStatus } from "@/components/layout/sync-status-context";
import { uploadInvoiceAction } from "@/app/(app)/facturas/actions";

export function UploadInvoiceForm() {
  const { setSyncing } = useSyncStatus();

  return (
    <form action={uploadInvoiceAction} onSubmit={() => setSyncing()} className="space-y-4">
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
