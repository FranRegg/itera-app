"use client";

import { createContext, useContext, useMemo, useRef, useState, useTransition } from "react";
import { linkProductAction } from "@/app/(app)/precios/actions";
import { selectClass, type ArticleOption } from "./add-source-form";

const MAX_RESULTS = 30;

// La lista de artículos viaja una sola vez a la página; cada fila la lee de acá en vez de recibirla entera.
const ArticleOptionsContext = createContext<ArticleOption[]>([]);

export function ArticleOptionsProvider({ articles, children }: { articles: ArticleOption[]; children: React.ReactNode }) {
  return <ArticleOptionsContext.Provider value={articles}>{children}</ArticleOptionsContext.Provider>;
}

function normalize(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** Relaciona un producto seguido con un artículo del stock. La lista recién se arma al tocarlo, con buscador. */
export function ProductArticleSelect({ productId, articleId }: { productId: string; articleId: string | null }) {
  const articles = useContext(ArticleOptionsContext);
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);

  const current = articleId ? articles.find((a) => a.id === articleId) : undefined;

  const results = useMemo(() => {
    if (!open) return [];
    const words = normalize(query).split(/\s+/).filter(Boolean);
    const matching = words.length
      ? articles.filter((a) => {
          const name = normalize(a.name);
          return words.every((w) => name.includes(w));
        })
      : articles;
    return matching.slice(0, MAX_RESULTS);
  }, [articles, open, query]);

  function choose(value: string | null) {
    setOpen(false);
    setQuery("");
    if (value === articleId) return;
    startTransition(() => linkProductAction(productId, value));
  }

  if (!open) {
    return (
      <button
        type="button"
        aria-label="Artículo del stock"
        className={`${selectClass} block w-full max-w-56 truncate text-left ${current ? "" : "text-muted-foreground"}`}
        disabled={pending}
        onClick={() => setOpen(true)}
      >
        {pending ? "Guardando…" : (current?.name ?? "Sin relacionar")}
      </button>
    );
  }

  return (
    <div
      ref={boxRef}
      className="w-56 space-y-1"
      onBlur={(e) => {
        // Se cierra al salir del buscador, salvo que el foco pase a una de sus opciones.
        if (!boxRef.current?.contains(e.relatedTarget as Node | null)) {
          setOpen(false);
          setQuery("");
        }
      }}
    >
      <input
        autoFocus
        type="search"
        aria-label="Buscar artículo del stock"
        placeholder="Buscar artículo…"
        className={`${selectClass} w-full`}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setOpen(false);
            setQuery("");
          }
        }}
      />
      {/* Sin el preventDefault, en el celular el buscador pierde el foco y se cierra antes del toque. */}
      <ul
        onMouseDown={(e) => e.preventDefault()}
        className="max-h-60 overflow-y-auto rounded-md border bg-popover text-sm shadow-md">
        <li>
          <button
            type="button"
            className="block w-full px-2 py-1.5 text-left text-muted-foreground hover:bg-accent"
            onClick={() => choose(null)}
          >
            Sin relacionar
          </button>
        </li>
        {results.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              className={`block w-full px-2 py-1.5 text-left hover:bg-accent ${a.id === articleId ? "font-medium" : ""}`}
              onClick={() => choose(a.id)}
            >
              {a.name}
            </button>
          </li>
        ))}
        {results.length === 0 && <li className="px-2 py-1.5 text-muted-foreground">No hay coincidencias.</li>}
      </ul>
    </div>
  );
}
