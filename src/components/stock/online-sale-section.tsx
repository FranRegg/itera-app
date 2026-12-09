"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { saveOnlineSaleAction, retrySyncAction } from "@/app/(app)/stock/actions";
import { useSyncStatus } from "@/components/layout/sync-status-context";
import { shrinkImageField } from "@/lib/shrink-image";
import { WooProductLinker } from "@/components/stock/woo-product-linker";
import type { Article, WcCategory } from "@/lib/supabase/types";

const STATUS_LABEL: Record<Article["wc_sync_status"], string> = {
  pending: "Pendiente",
  synced: "Sincronizado",
  error: "Error",
};

const STATUS_VARIANT: Record<Article["wc_sync_status"], "secondary" | "default" | "destructive"> = {
  pending: "secondary",
  synced: "default",
  error: "destructive",
};

export function OnlineSaleSection({
  article,
  categories,
  autoMargin,
}: {
  article: Article;
  categories: WcCategory[];
  autoMargin: number | null;
}) {
  const [pending, setPending] = useState(false);
  const { setSyncing, setIdle, setError } = useSyncStatus();
  const mounted = useRef(false);

  // Refleja en el logo del header el resultado real del último sync (no solo
  // "estuvo cargando"): se actualiza cuando `article` llega con datos
  // frescos tras el revalidatePath del server action.
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (article.wc_sync_status === "error") {
      setError();
    } else {
      setIdle();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [article.wc_sync_status, article.wc_last_synced_at]);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="text-base">Venta online</CardTitle>
        <div className="flex items-center gap-2">
          <Badge variant={STATUS_VARIANT[article.wc_sync_status]}>
            {STATUS_LABEL[article.wc_sync_status]}
          </Badge>
          {article.wc_sync_status === "error" && (
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={async () => {
                setPending(true);
                setSyncing();
                await retrySyncAction(article.id);
                setPending(false);
              }}
            >
              Reintentar sync
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {article.wc_sync_status === "error" && article.wc_sync_error && (
          <p className="mb-4 text-sm text-destructive">{article.wc_sync_error}</p>
        )}
        <div className="mb-4">
          <WooProductLinker
            articleId={article.id}
            linkedId={article.woocommerce_product_id}
            defaultQuery={article.name}
          />
        </div>
        <form
          action={async (formData) => {
            setPending(true);
            if (formData.get("sell_online") === "on") setSyncing();
            await shrinkImageField(formData, "image");
            await saveOnlineSaleAction(article.id, formData);
            setPending(false);
          }}
          className="space-y-4"
        >
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="sell_online" defaultChecked={article.sell_online} />
            Vender en la web
          </label>
          {!article.woocommerce_product_id && (
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <input type="checkbox" name="create_new" />
              Crear como producto nuevo en la web (si no existe todavía)
            </label>
          )}

          <div className="space-y-2">
            <Label htmlFor="margin_pct">Margen propio (%)</Label>
            <Input
              id="margin_pct"
              name="margin_pct"
              type="number"
              min={0}
              step="0.1"
              placeholder="El de la categoría"
              defaultValue={article.margin_pct ?? ""}
              className="w-40"
            />
          </div>

          {autoMargin !== null ? (
            <p className="text-sm">
              <input type="hidden" name="auto_priced" value="1" />
              <span className="font-medium">Precio automático:</span>{" "}
              {article.sale_price !== null
                ? `${article.sale_price_currency ?? "ARS"} ${Number(article.sale_price).toLocaleString("es-AR")}`
                : "sin calcular (falta costo)"}
              <span className="text-muted-foreground"> · margen {autoMargin}% sobre el último costo</span>
            </p>
          ) : (
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="sale_price">Precio de venta</Label>
              <Input
                id="sale_price"
                name="sale_price"
                type="number"
                min={0}
                step="0.01"
                defaultValue={article.sale_price ?? ""}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="sale_price_currency">Moneda</Label>
              <select
                id="sale_price_currency"
                name="sale_price_currency"
                defaultValue={article.sale_price_currency ?? "ARS"}
                className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
              >
                <option value="ARS">ARS</option>
                <option value="USD">USD</option>
              </select>
            </div>
          </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="description">Descripción</Label>
            <textarea
              id="description"
              name="description"
              defaultValue={article.description ?? ""}
              className="min-h-20 w-full rounded-md border border-input bg-transparent p-2 text-sm"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="wc_category_id">Categoría WooCommerce</Label>
            <select
              id="wc_category_id"
              name="wc_category_id"
              defaultValue={article.wc_category_id ?? ""}
              className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
            >
              <option value="">Sin categoría</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="image">Foto</Label>
            <input id="image" name="image" type="file" accept="image/*" />
          </div>

          <Button type="submit" disabled={pending}>
            Guardar y publicar
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
