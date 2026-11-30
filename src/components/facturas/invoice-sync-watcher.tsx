"use client";

import { useEffect } from "react";
import { useSyncStatus } from "@/components/layout/sync-status-context";

/**
 * No renderiza nada: solo avisa al logo del header cómo terminó la
 * extracción con Gemini de esta factura. Cubre tanto el caso de "recién
 * subida y redirigida acá" como el de volver a entrar a una factura vieja.
 */
export function InvoiceSyncWatcher({
  hasItems,
  isConfirmed,
}: {
  hasItems: boolean;
  isConfirmed: boolean;
}) {
  const { setIdle, setError } = useSyncStatus();

  useEffect(() => {
    if (!hasItems && !isConfirmed) {
      setError();
    } else {
      setIdle();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasItems, isConfirmed]);

  return null;
}
