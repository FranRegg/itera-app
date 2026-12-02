"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addSourceAction } from "@/app/(app)/precios/actions";
import type { PriceSourceKind } from "@/lib/supabase/types";

export type ArticleOption = { id: string; name: string };

export const selectClass =
  "h-9 rounded-md border border-input bg-transparent px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function AddSourceForm({ articles }: { articles: ArticleOption[] }) {
  const [url, setUrl] = useState("");
  const [kind, setKind] = useState<PriceSourceKind>("product");
  const [articleId, setArticleId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      setError(null);
      const result = await addSourceAction({ url, kind, articleId: articleId || null });
      if (result.error) setError(result.error);
      else {
        setUrl("");
        setArticleId("");
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="space-y-1">
        <Label htmlFor="source_url">Link</Label>
        <Input
          id="source_url"
          placeholder="https://www.uniontools.com.ar/producto/..."
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="source_kind">Tipo</Label>
          <select
            id="source_kind"
            className={selectClass}
            value={kind}
            onChange={(e) => setKind(e.target.value as PriceSourceKind)}
          >
            <option value="product">Un producto</option>
            <option value="list">Tienda o búsqueda</option>
          </select>
        </div>
        {kind === "product" && (
          <div className="space-y-1">
            <Label htmlFor="source_article">Artículo del stock (opcional)</Label>
            <select
              id="source_article"
              className={selectClass}
              value={articleId}
              onChange={(e) => setArticleId(e.target.value)}
            >
              <option value="">Ninguno</option>
              {articles.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <Button type="submit" disabled={pending || url.trim() === ""}>
          {pending ? "Leyendo la página…" : "Agregar"}
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </form>
  );
}
