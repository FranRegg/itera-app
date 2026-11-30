"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

export type SyncStatus = "idle" | "syncing" | "error";

type SyncStatusContextValue = {
  status: SyncStatus;
  setSyncing: () => void;
  setIdle: () => void;
  setError: () => void;
};

const SyncStatusContext = createContext<SyncStatusContextValue | null>(null);

/**
 * Estado global del "¿está sincronizando algo ahora mismo?" para animar el
 * logo del header. Varias partes de la app (venta online en WooCommerce,
 * extracción de facturas con Gemini) pueden marcar syncing/error desde
 * cualquier punto del árbol sin pasarse props manualmente.
 *
 * El error se limpia solo: si llega un nuevo "syncing", vuelve a probar
 * desde cero.
 */
export function SyncStatusProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<SyncStatus>("idle");
  const errorTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearErrorTimeout = useCallback(() => {
    if (errorTimeout.current) {
      clearTimeout(errorTimeout.current);
      errorTimeout.current = null;
    }
  }, []);

  const setSyncing = useCallback(() => {
    clearErrorTimeout();
    setStatus("syncing");
  }, [clearErrorTimeout]);

  const setIdle = useCallback(() => {
    clearErrorTimeout();
    setStatus("idle");
  }, [clearErrorTimeout]);

  const setError = useCallback(() => {
    clearErrorTimeout();
    setStatus("error");
    // El estado de error se muestra un rato y después vuelve a quedar en
    // reposo, para que no quede un ícono rojo pegado para siempre.
    errorTimeout.current = setTimeout(() => setStatus("idle"), 8000);
  }, [clearErrorTimeout]);

  const value = useMemo(
    () => ({ status, setSyncing, setIdle, setError }),
    [status, setSyncing, setIdle, setError]
  );

  return <SyncStatusContext.Provider value={value}>{children}</SyncStatusContext.Provider>;
}

export function useSyncStatus(): SyncStatusContextValue {
  const ctx = useContext(SyncStatusContext);
  if (!ctx) throw new Error("useSyncStatus debe usarse dentro de <SyncStatusProvider>");
  return ctx;
}
