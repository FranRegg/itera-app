"use client";

import { Button } from "@/components/ui/button";
import { useSyncStatus } from "@/components/layout/sync-status-context";
import { retryExtractionAction } from "@/app/(app)/facturas/actions";

export function RetryExtractionForm({ invoiceId }: { invoiceId: string }) {
  const { setSyncing } = useSyncStatus();

  return (
    <form action={retryExtractionAction.bind(null, invoiceId)} onSubmit={() => setSyncing()}>
      <Button type="submit" variant="outline">
        Reintentar extracción
      </Button>
    </form>
  );
}
