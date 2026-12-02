"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { generateRecommendationAction } from "@/app/(app)/recomendaciones/actions";

/** Botón "Generar de nuevo"; con autoStart genera solo al abrir la página. */
export function RecommendationGenerator({ autoStart }: { autoStart: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  const generate = useCallback(() => {
    startTransition(async () => {
      setError(null);
      const result = await generateRecommendationAction();
      if (result.error) setError(result.error);
    });
  }, []);

  useEffect(() => {
    // El ref evita una segunda generación (StrictMode monta dos veces en desarrollo).
    if (autoStart && !started.current) {
      started.current = true;
      generate();
    }
  }, [autoStart, generate]);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button onClick={generate} disabled={pending}>
        {pending ? "Generando recomendación…" : "Generar de nuevo"}
      </Button>
      {pending && (
        <span className="text-sm text-muted-foreground">Puede tardar unos segundos.</span>
      )}
      {error && <span className="text-sm text-destructive">{error}</span>}
    </div>
  );
}
