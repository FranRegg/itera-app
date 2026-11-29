"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { saveOnlineSaleAction, retrySyncAction } from "@/app/(app)/stock/actions";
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
}: {
  article: Article;
  categories: WcCategory[];
}) {
  const [pending, setPending] = useState(false);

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
        <form
          action={async (formData) => {
            setPending(true);
            await saveOnlineSaleAction(article.id, formData);
            setPending(false);
          }}
          className="space-y-4"
        >
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="sell_online" defaultChecked={article.sell_online} />
            Vender en la web
          </label>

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
