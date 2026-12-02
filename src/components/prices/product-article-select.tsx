"use client";

import { useTransition } from "react";
import { linkProductAction } from "@/app/(app)/precios/actions";
import { selectClass, type ArticleOption } from "./add-source-form";

export function ProductArticleSelect({
  productId,
  articleId,
  articles,
}: {
  productId: string;
  articleId: string | null;
  articles: ArticleOption[];
}) {
  const [pending, startTransition] = useTransition();

  return (
    <select
      aria-label="Artículo del stock"
      className={`${selectClass} max-w-56`}
      value={articleId ?? ""}
      disabled={pending}
      onChange={(e) => {
        const value = e.target.value || null;
        startTransition(() => linkProductAction(productId, value));
      }}
    >
      <option value="">Sin relacionar</option>
      {articles.map((a) => (
        <option key={a.id} value={a.id}>
          {a.name}
        </option>
      ))}
    </select>
  );
}
