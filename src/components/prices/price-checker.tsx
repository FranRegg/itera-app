"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { checkPricesAction } from "@/app/(app)/precios/actions";

/** Botón "Revisar ahora"; con autoStart revisa solo al abrir la página. */
export function PriceChecker({ autoStart }: { autoStart: boolean }) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const started = useRef(false);

  const check = useCallback(() => {
    startTransition(async () => {
      setMessage(null);
      const result = await checkPricesAction();
      if (result.error) setMessage(result.error);
      else if (result.failed > 0) {
        setMessage(`${result.failed} link(s) no se pudieron leer: mirá el detalle abajo.`);
      }
    });
  }, []);

  useEffect(() => {
    // El ref evita una segunda revisión (StrictMode monta dos veces en desarrollo).
    if (autoStart && !started.current) {
      started.current = true;
      check();
    }
  }, [autoStart, check]);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button onClick={check} disabled={pending}>
        {pending ? "Revisando precios…" : "Revisar ahora"}
      </Button>
      {message && <span className="text-sm text-destructive">{message}</span>}
    </div>
  );
}
