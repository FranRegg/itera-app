import { cache } from "react";
import { getTechPricesData } from "@/lib/services/tech-prices";
import { TechPricesPanel } from "@/components/prices/tech-prices-panel";
import { Skeleton } from "@/components/ui/skeleton";

// Lectura de WooCommerce compartida entre el contador de la pestaña y su contenido (una sola por pedido).
const loadTechPrices = cache(getTechPricesData);

/** Contador de precios viejos en la pestaña "Tecnología". Va dentro de un Suspense: no frena el resto. */
export async function TechStaleBadge() {
  const { stale } = await loadTechPrices();
  if (stale === 0) return null;
  return <span className="ml-1.5 rounded-full bg-amber-500 px-1.5 text-xs font-semibold text-white">{stale}</span>;
}

/** Contenido de la pestaña "Tecnología". Va dentro de un Suspense: mientras lee la web se ve TechTabFallback. */
export async function TechTabContent() {
  const tech = await loadTechPrices();
  if (tech.error) return <p className="text-sm text-destructive">{tech.error}</p>;
  return <TechPricesPanel rows={tech.rows} stores={tech.stores} dollar={tech.dollar} />;
}

export function TechTabFallback() {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Leyendo los productos de la web…</p>
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-8 w-full" />
    </div>
  );
}
