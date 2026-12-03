"use client";

import { useEffect, useRef } from "react";
import { useSyncStatus } from "./sync-status-context";
import { runDailyPricesAction } from "@/app/(app)/precios/pricing-actions";

/** Al abrir la app, recalcula los precios automáticos si hoy todavía no se hizo. */
export function AutoPriceRunner() {
  const { setSyncing, setIdle, setError } = useSyncStatus();
  const started = useRef(false);

  useEffect(() => {
    // El ref evita una segunda corrida (StrictMode monta dos veces en desarrollo).
    if (started.current) return;
    started.current = true;
    setSyncing();
    runDailyPricesAction()
      .then((summary) => {
        if (summary && (!summary.ok || summary.publish_errors > 0)) setError();
        else setIdle();
      })
      .catch((err) => {
        console.error("[precios] falló el recálculo diario:", err);
        setError();
      });
  }, [setSyncing, setIdle, setError]);

  return null;
}
