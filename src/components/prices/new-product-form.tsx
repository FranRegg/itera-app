"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ImagePlus, Loader2, Search, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createWebProductAction,
  researchProductAction,
  suggestPhotoColorsAction,
  uploadPhotoAction,
  type CreateResult,
} from "@/app/(app)/precios/nuevo-producto/actions";
import { configId, configLabel, draftConfigs, isPhoneDraft, isSimpleDraft, type ProductDraft } from "@/lib/web-products/draft";
import { suggestPrices } from "@/lib/web-products/suggest";
import type { ResearchSource } from "@/lib/ai/gemini/product-research";
import type { StoredOffer } from "@/lib/tech-prices/match";
import type { CompetitorStore } from "@/lib/supabase/types";
import { shrinkImage } from "@/lib/shrink-image";
import { STORE_NOTES } from "@/lib/tech-prices/stores";

const MAX_PHOTOS = 12;

const STORES: { store: CompetitorStore; label: string }[] = [
  { store: "rosario_norte", label: "Rosario Norte" },
  { store: "irosariocentro", label: "iRosarioCentro" },
  { store: "hutec", label: "Hutec" },
  { store: "star", label: "Star" },
];

type Photo = { key: string; name: string; url: string | null; color: string; error: string | null };

const usd = (n: number) => `US$ ${n.toLocaleString("es-AR")}`;

function parsePrice(text: string): number | null {
  const t = text.trim().replace(/\./g, "").replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) && n > 0 ? n : NaN;
}

function Chips({
  label,
  values,
  onChange,
  placeholder,
}: {
  label: string;
  values: string[];
  onChange: (v: string[]) => void;
  placeholder: string;
}) {
  const [text, setText] = useState("");
  const add = () => {
    const v = text.trim();
    if (v && !values.includes(v)) onChange([...values, v]);
    setText("");
  };
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <div className="flex flex-wrap items-center gap-1.5">
        {values.map((v) => (
          <span key={v} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-0.5 text-sm text-primary">
            {v}
            <button type="button" onClick={() => onChange(values.filter((x) => x !== v))} aria-label={`Quitar ${v}`}>
              <X className="size-3" />
            </button>
          </span>
        ))}
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          onBlur={add}
          placeholder={placeholder}
          className="h-7 w-36"
        />
      </div>
    </div>
  );
}

export function NewProductForm() {
  const [model, setModel] = useState("");
  const [link, setLink] = useState("");
  const [researching, startResearch] = useTransition();
  const [researchError, setResearchError] = useState<{ text: string; needsLink: boolean } | null>(null);

  const [draft, setDraft] = useState<ProductDraft | null>(null);
  const [sources, setSources] = useState<ResearchSource[]>([]);
  const [duplicate, setDuplicate] = useState<{ id: number; name: string } | null>(null);
  const [offers, setOffers] = useState<StoredOffer[]>([]);
  const [priceEdits, setPriceEdits] = useState<Record<string, string>>({});

  const [photos, setPhotos] = useState<Photo[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const batchId = useRef(crypto.randomUUID());

  const [creating, startCreate] = useTransition();
  const [createError, setCreateError] = useState<string | null>(null);
  const [created, setCreated] = useState<Extract<CreateResult, { ok: true }> | null>(null);

  const configs = useMemo(() => (draft ? draftConfigs(draft) : []), [draft]);
  const simple = draft !== null && isSimpleDraft(draft);
  const suggestions = useMemo(() => (draft ? suggestPrices(draft, offers) : {}), [draft, offers]);

  function research() {
    setResearchError(null);
    startResearch(async () => {
      const r = await researchProductAction(model, link);
      if (!r.ok) {
        setResearchError({ text: r.error, needsLink: !!r.needsLink });
        return;
      }
      setDraft(r.draft);
      setSources(r.sources);
      setDuplicate(r.duplicate);
      setOffers(r.offers);
      setPriceEdits({});
      setCreated(null);
    });
  }

  const update = (patch: Partial<ProductDraft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  async function addFiles(files: File[]) {
    const room = MAX_PHOTOS - photos.length;
    const list = files.filter((f) => f.type.startsWith("image/")).slice(0, Math.max(0, room));
    if (list.length === 0) return;
    const added: Photo[] = list.map((f) => ({ key: crypto.randomUUID(), name: f.name, url: null, color: "", error: null }));
    setPhotos((p) => [...p, ...added]);
    setUploading(true);
    const urls: { key: string; url: string }[] = [];
    for (const [i, file] of list.entries()) {
      const fd = new FormData();
      fd.set("batch", batchId.current);
      fd.set("photo", await shrinkImage(file));
      let r: { url: string } | { error: string };
      try {
        r = await uploadPhotoAction(fd);
      } catch {
        r = { error: `${file.name}: no se pudo subir (¿pesa demasiado?)` };
      }
      const key = added[i].key;
      if ("url" in r) urls.push({ key, url: r.url });
      setPhotos((p) => p.map((x) => (x.key === key ? { ...x, ...("url" in r ? { url: r.url } : { error: r.error }) } : x)));
    }
    if (draft && urls.length > 0) {
      const colors = await suggestPhotoColorsAction(urls.map((u) => u.url), draft.colors);
      setPhotos((p) =>
        p.map((x) => {
          const i = urls.findIndex((u) => u.key === x.key);
          return i >= 0 && colors[i] && x.color === "" ? { ...x, color: colors[i] as string } : x;
        }),
      );
    }
    setUploading(false);
  }

  function movePhoto(index: number, delta: number) {
    setPhotos((p) => {
      const next = [...p];
      const [item] = next.splice(index, 1);
      next.splice(index + delta, 0, item);
      return next;
    });
  }

  function create(status: "draft" | "publish") {
    if (!draft) return;
    setCreateError(null);
    const prices: Record<string, number | null> = {};
    for (const c of configs) {
      const id = configId(c);
      const text = priceEdits[id] ?? (suggestions[id]?.lowest?.toString() ?? "");
      const p = parsePrice(text);
      if (Number.isNaN(p)) {
        setCreateError(`Precio inválido en ${configLabel(c)}`);
        return;
      }
      prices[id] = p;
    }
    const ready = photos.filter((p) => p.url !== null).map((p) => ({ url: p.url as string, color: p.color }));
    startCreate(async () => {
      const r = await createWebProductAction({ draft, prices, photos: ready, status });
      if (r.ok) setCreated(r);
      else setCreateError(r.error);
    });
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3 rounded-xl border bg-card p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="model">Modelo</Label>
            <Input id="model" value={model} onChange={(e) => setModel(e.target.value)} placeholder="iPhone 18 Pro Max" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="link">Link de la ficha técnica (opcional)</Label>
            <Input
              id="link"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="https://www.apple.com/…/specs/"
              aria-invalid={researchError?.needsLink || undefined}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={research} disabled={researching || !model.trim()}>
            {researching ? <Loader2 className="animate-spin" /> : <Search />}
            {researching ? "Buscando datos…" : "Buscar datos"}
          </Button>
          <span className="text-xs text-muted-foreground">
            Con link, la IA lee solo esa página. Puede tardar hasta 30 segundos.
          </span>
        </div>
        {researchError && <p className="text-sm text-destructive">{researchError.text}</p>}
      </div>

      {draft && (
        <>
          {duplicate && (
            <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
              Ya hay un producto parecido en la web: <strong>{duplicate.name}</strong> (#{duplicate.id}). Revisá que no lo
              estés duplicando.
            </p>
          )}

          <div className="space-y-4 rounded-xl border bg-card p-4">
            <h2 className="font-semibold">Datos</h2>
            {!simple && (draft.storages.length === 0 || draft.colors.length === 0) && (
              <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-800">
                La página no tenía {draft.storages.length === 0 ? "los almacenamientos" : ""}
                {draft.storages.length === 0 && draft.colors.length === 0 ? " ni " : ""}
                {draft.colors.length === 0 ? "los colores" : ""}: agregalos abajo (escribí y apretá Enter).
              </p>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="name">Nombre</Label>
              <Input id="name" value={draft.name} onChange={(e) => update({ name: e.target.value })} />
            </div>
            {simple && (
              <p className="text-sm text-muted-foreground">
                Los AirPods se publican como producto simple en Auriculares: un solo precio, sin almacenamiento ni colores.
              </p>
            )}
            {!simple && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Chips label="Almacenamientos" values={draft.storages} onChange={(storages) => update({ storages })} placeholder="ej. 2TB" />
              <Chips label="Colores" values={draft.colors} onChange={(colors) => update({ colors })} placeholder="agregar color" />
              {(!isPhoneDraft(draft) || draft.screens.length > 0) && (
                <Chips label="Pantallas (pulgadas)" values={draft.screens} onChange={(screens) => update({ screens })} placeholder="ej. 13" />
              )}
              {draft.family === "macbook" && (
                <Chips label="RAM (GB)" values={draft.rams} onChange={(rams) => update({ rams })} placeholder="ej. 24" />
              )}
            </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="description">Descripción</Label>
              <textarea
                id="description"
                value={draft.description}
                onChange={(e) => update({ description: e.target.value })}
                className="min-h-56 w-full rounded-md border border-input bg-transparent p-2 text-sm"
              />
            </div>
            {sources.length > 0 && (
              <div className="text-xs text-muted-foreground">
                Fuentes:{" "}
                {sources.map((s, i) => (
                  <span key={s.url}>
                    {i > 0 && " · "}
                    <a href={s.url} target="_blank" rel="noreferrer" className="hover:underline">
                      {s.title}
                    </a>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3 rounded-xl border bg-card p-4">
            <h2 className="font-semibold">Precios (USD)</h2>
            <p className="text-xs text-muted-foreground">
              Vienen con el más bajo de la competencia. Si lo dejás vacío, esa configuración se crea sin precio y la web no
              la vende.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="py-1.5 pr-3 font-medium">Configuración</th>
                    {STORES.map((s) => (
                      <th key={s.store} className="py-1.5 pr-3 text-right font-medium" title={STORE_NOTES[s.store]}>
                        {s.label}
                        {STORE_NOTES[s.store] && <span className="text-amber-600">*</span>}
                      </th>
                    ))}
                    <th className="w-32 py-1.5 font-medium">Tu precio</th>
                  </tr>
                </thead>
                <tbody>
                  {configs.map((c) => {
                    const id = configId(c);
                    const s = suggestions[id];
                    return (
                      <tr key={id} className="border-t">
                        <td className="py-1.5 pr-3">{configLabel(c)}</td>
                        {STORES.map((st) => {
                          const m = s?.matches[st.store];
                          return (
                            <td key={st.store} className="py-1.5 pr-3 text-right whitespace-nowrap" title={m?.name}>
                              {m ? usd(m.priceUsd) : "—"}
                            </td>
                          );
                        })}
                        <td className="py-1.5">
                          <Input
                            inputMode="decimal"
                            className="h-8"
                            value={priceEdits[id] ?? (s?.lowest?.toString() ?? "")}
                            onChange={(e) => setPriceEdits((p) => ({ ...p, [id]: e.target.value }))}
                            aria-label={`Precio ${configLabel(c)}`}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {STORES.filter((s) => STORE_NOTES[s.store]).map((s) => (
              <p key={s.store} className="text-xs text-amber-700">
                * {STORE_NOTES[s.store]}
              </p>
            ))}
          </div>

          <div className="space-y-3 rounded-xl border bg-card p-4">
            <h2 className="font-semibold">Fotos</h2>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                void addFiles([...e.dataTransfer.files]);
              }}
              onClick={() => fileInput.current?.click()}
              className={`flex cursor-pointer flex-col items-center gap-1 rounded-lg border-2 border-dashed p-6 text-sm text-muted-foreground ${
                dragOver ? "border-primary bg-primary/5" : ""
              }`}
            >
              <ImagePlus className="size-6" />
              Arrastrá las fotos acá o hacé clic (JPG, PNG o WebP, hasta 10 MB, máximo {MAX_PHOTOS}).
              <span className="text-xs">Se encuadran en 1200×1200 con fondo blanco. La primera de cada color va en su variante.</span>
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                hidden
                onChange={(e) => {
                  void addFiles([...(e.target.files ?? [])]);
                  e.target.value = "";
                }}
              />
            </div>
            {uploading && (
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="size-3 animate-spin" /> Procesando fotos y sugiriendo colores…
              </p>
            )}
            {photos.length > 0 && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
                {photos.map((p, i) => (
                  <div key={p.key} className="space-y-1.5 rounded-lg border p-2">
                    <div className="flex aspect-square items-center justify-center overflow-hidden rounded bg-white">
                      {p.url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.url} alt={p.name} className="size-full object-contain" />
                      ) : p.error ? (
                        <span className="p-1 text-center text-xs text-destructive">{p.error}</span>
                      ) : (
                        <Loader2 className="size-5 animate-spin text-muted-foreground" />
                      )}
                    </div>
                    {i === 0 && p.url && <div className="text-center text-[10px] font-medium text-primary">PRINCIPAL</div>}
                    <select
                      value={p.color}
                      onChange={(e) => setPhotos((list) => list.map((x) => (x.key === p.key ? { ...x, color: e.target.value } : x)))}
                      className="h-7 w-full rounded-md border border-input bg-transparent px-1 text-xs"
                      aria-label={`Color de ${p.name}`}
                    >
                      <option value="">Sin color (solo galería)</option>
                      {draft.colors.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <div className="flex justify-between">
                      <Button size="icon-xs" variant="ghost" disabled={i === 0} onClick={() => movePhoto(i, -1)} aria-label="Mover antes">
                        <ArrowUp />
                      </Button>
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        disabled={i === photos.length - 1}
                        onClick={() => movePhoto(i, 1)}
                        aria-label="Mover después"
                      >
                        <ArrowDown />
                      </Button>
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        onClick={() => setPhotos((list) => list.filter((x) => x.key !== p.key))}
                        aria-label="Quitar foto"
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" onClick={() => create("draft")} disabled={creating || uploading}>
              {creating ? "Creando…" : "Guardar como borrador"}
            </Button>
            <Button onClick={() => create("publish")} disabled={creating || uploading}>
              Publicar
            </Button>
            {createError && <span className="text-sm text-destructive">{createError}</span>}
          </div>

          {created && (
            <div
              className={`rounded-lg border p-3 text-sm ${
                created.errors.length ? "border-amber-300 bg-amber-50 text-amber-800" : "border-emerald-300 bg-emerald-50 text-emerald-800"
              }`}
            >
              Producto #{created.productId} creado{simple ? "" : ` con ${created.variations} variante(s)`}.{" "}
              <a href={created.permalink} target="_blank" rel="noreferrer" className="font-medium underline">
                Ver en la web
              </a>{" "}
              ·{" "}
              <Link href="/precios" className="font-medium underline">
                Volver a Precios
              </Link>
              {created.errors.length > 0 && <div className="mt-1">Errores en variantes: {created.errors.join(" · ")}</div>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
