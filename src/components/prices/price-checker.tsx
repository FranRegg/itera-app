"use client";

import { useCallback, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { checkPricesAction } from "@/app/(app)/precios/actions";

/** Botón "Revisar ahora": los precios se revisan solo a mano, nunca solos al abrir la página. */
export function PriceChecker() {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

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

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button onClick={check} disabled={pending}>
        {pending ? "Revisando precios…" : "Revisar ahora"}
      </Button>
      {message && <span className="text-sm text-destructive">{message}</span>}
    </div>
  );
}
