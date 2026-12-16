"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Download, ImagePlus, Loader2, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { blurOnWheel } from "@/lib/blur-on-wheel";
import { readPriceListAction, type CompetitorOfferLite } from "@/app/(app)/lista-precios/actions";
import type { PriceListItem } from "@/lib/price-list/items";
import { arsPrice, competitorForItem, suggestPrice } from "@/lib/price-list/pricing";
import {
  DEFAULT_STORY_TITLE,
  STORY_DEFAULTS,
  storyPages,
  type ListKind,
} from "@/lib/price-list/story";
import type { CompetitorStore } from "@/lib/supabase/types";
import { shrinkImage } from "@/lib/shrink-image";

const STORE_LABELS: Record<CompetitorStore, string> = {
  rosario_norte: "iPhone Rosario Norte",
  irosariocentro: "iRosarioCentro",
  hutec: "Hutec",
  star: "Star Computación",
};

type Row = PriceListItem & { priceUsd: number; edited: boolean; selected: boolean };
type Story = { url: string; name: string };

const ars = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });

export function PriceListEditor({ today }: { today: string }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [offers, setOffers] = useState<CompetitorOfferLite[]>([]);
  const [dollar, setDollar] = useState<number | null>(null);
  const [blueSell, setBlueSell] = useState<number | null>(null);
  const [rounding, setRounding] = useState(1000);
  const [title, setTitle] = useState(DEFAULT_STORY_TITLE);
  const [kind, setKind] = useState<ListKind>("used");
  const [readKind, setReadKind] = useState<ListKind>("used");
  const [subtitle, setSubtitle] = useState(STORY_DEFAULTS.used.subtitle);
  const [warranty, setWarranty] = useState(STORY_DEFAULTS.used.warranty);
  const [error, setError] = useState<string | null>(null);
  const [stories, setStories] = useState<Story[]>([]);
  const [reading, startReading] = useTransition();
  const [generating, setGenerating] = useState(false);

  const selectedCount = rows.filter((r) => r.selected).length;
  const competitors = useMemo(() => new Map(rows.map((r) => [r.id, competitorForItem(r, offers)])), [rows, offers]);

  // Libera las imágenes generadas al reemplazarlas o salir.
  useEffect(() => () => stories.forEach((s) => URL.revokeObjectURL(s.url)), [stories]);

  function priced(items: PriceListItem[], list: CompetitorOfferLite[]): Row[] {
    return items.map((i) => ({
      ...i,
      priceUsd: suggestPrice(i.costUsd, competitorForItem(i, list)?.priceUsd ?? null),
      edited: false,
      selected: false,
    }));
  }

  function read() {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError("Elegí una imagen de la lista.");
      return;
    }
    setError(null);
    setStories([]);
    const fd = new FormData();
    fd.append("kind", kind);
    startReading(async () => {
      // Más resolución que una foto de producto: Gemini tiene que leer los precios.
      fd.append("image", await shrinkImage(file, 2400));
      const result = await readPriceListAction(fd);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setOffers(result.offers);
      setDollar(result.dollar);
      setBlueSell(result.blueSell);
      setRounding(result.rounding);
      setRows(priced(result.items, result.offers));
      setReadKind(kind);
      setSubtitle(STORY_DEFAULTS[kind].subtitle);
      setWarranty(STORY_DEFAULTS[kind].warranty);
    });
  }

  function update(id: string, patch: Partial<Row>) {
    setRows((list) => list.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    setStories([]);
  }

  function recalc() {
    setRows((list) =>
      list.map((r) => (r.edited ? r : { ...r, priceUsd: suggestPrice(r.costUsd, competitors.get(r.id)?.priceUsd ?? null) })),
    );
    setStories([]);
  }

  async function generate() {
    const valid = rows.filter((r) => r.selected && r.model.trim() && r.priceUsd > 0);
    if (valid.length === 0) {
      setError("Tildá en la tabla los equipos que querés en la historia (con precio).");
      return;
    }
    setError(null);
    setGenerating(true);
    try {
      const pages = storyPages(valid, { dollar, rounding, title, subtitle, warranty, date: today });
      const result: Story[] = [];
      for (const page of pages) {
        const res = await fetch("/lista-precios/historia", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(page),
        });
        if (!res.ok) throw new Error(`No se pudo generar la historia ${page.page} (${res.status})`);
        result.push({
          url: URL.createObjectURL(await res.blob()),
          name: `historia-${page.page}-de-${page.pages}.png`,
        });
      }
      setStories(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudieron generar las historias.");
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>1. Foto de la lista</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <div className="flex overflow-hidden rounded-md border" role="radiogroup" aria-label="Tipo de lista">
            {(
              [
                ["used", "Usados"],
                ["new", "Sellados"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={kind === value}
                onClick={() => setKind(value)}
                className={`px-4 py-2 text-sm font-medium ${kind === value ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <Input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="max-w-sm" />
          <Button onClick={read} disabled={reading}>
            {reading ? <Loader2 className="animate-spin" /> : <Sparkles />}
            {reading ? "Leyendo…" : "Leer lista"}
          </Button>
          <span className="text-sm text-muted-foreground">JPG, PNG o WebP, hasta 10 MB.</span>
        </CardContent>
      </Card>

      {error && <p className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}

      {rows.length > 0 && (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <CardTitle>2. Revisá los precios ({rows.length} equipos)</CardTitle>
            <Button variant="outline" size="sm" onClick={recalc}>
              <RefreshCw />
              Recalcular precios
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Tildá los equipos que van en la historia. Precio sugerido: 10 USD por debajo del más barato de la competencia
              ({readKind === "new" ? "sellados" : "usados"}), entre costo +20 y costo +30;
              sin competencia, costo +25. Recalcular no toca los precios que cambiaste a mano.
              {dollar === null
                ? " Hoy no hay dólar blue cargado: las historias salen sin precio en pesos."
                : ` Pesos con el dólar de precios de la web: ${ars.format(dollar)}${
                    blueSell !== null ? ` (blue venta ${ars.format(blueSell)} + ajuste ${ars.format(dollar - blueSell)})` : ""
                  }, redondeado a $${rounding.toLocaleString("es-AR")}.`}
            </p>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>
                      <input
                        type="checkbox"
                        className="size-4"
                        checked={rows.length > 0 && rows.every((r) => r.selected)}
                        onChange={(e) => {
                          const on = e.target.checked;
                          setRows((list) => list.map((r) => ({ ...r, selected: on })));
                          setStories([]);
                        }}
                        aria-label="Elegir todos para la historia"
                        title="Elegir todos"
                      />
                    </TableHead>
                    <TableHead>Modelo</TableHead>
                    <TableHead>Almac.</TableHead>
                    <TableHead>Bat. %</TableHead>
                    <TableHead>Color</TableHead>
                    <TableHead className="text-right">Costo</TableHead>
                    <TableHead className="text-right">Competencia</TableHead>
                    <TableHead className="text-right">Precio USD</TableHead>
                    <TableHead className="text-right">Pesos</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => {
                    const comp = competitors.get(r.id);
                    return (
                      <TableRow key={r.id}>
                        <TableCell>
                          <input
                            type="checkbox"
                            className="size-4"
                            checked={r.selected}
                            onChange={(e) => update(r.id, { selected: e.target.checked })}
                            aria-label="Incluir en la historia"
                          />
                        </TableCell>
                        <TableCell>
                          <Input value={r.model} onChange={(e) => update(r.id, { model: e.target.value })} className="h-8 min-w-40" />
                          {r.notes && <div className="mt-1 text-xs text-muted-foreground">{r.notes}</div>}
                        </TableCell>
                        <TableCell>
                          <Input
                            value={r.storage ?? ""}
                            onChange={(e) => update(r.id, { storage: e.target.value || null })}
                            className="h-8 w-20"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            min={0}
                            max={100}
                            value={r.battery ?? ""}
                            onWheel={blurOnWheel}
                            onChange={(e) => update(r.id, { battery: e.target.value === "" ? null : Number(e.target.value) })}
                            className="h-8 w-16"
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            value={r.color ?? ""}
                            onChange={(e) => update(r.id, { color: e.target.value || null })}
                            className="h-8 w-28"
                          />
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          <Input
                            type="number"
                            value={r.costUsd}
                            onWheel={blurOnWheel}
                            onChange={(e) => update(r.id, { costUsd: Number(e.target.value) || 0 })}
                            className="ml-auto h-8 w-20 text-right"
                          />
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {comp ? (
                            <span title={`${STORE_LABELS[comp.store]}: ${comp.name}`} className="cursor-help underline decoration-dotted">
                              US$ {comp.priceUsd}
                            </span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Input
                            type="number"
                            value={r.priceUsd}
                            onWheel={blurOnWheel}
                            onChange={(e) => update(r.id, { priceUsd: Number(e.target.value) || 0, edited: true })}
                            className={`ml-auto h-8 w-24 text-right font-semibold ${r.edited ? "border-primary" : ""}`}
                          />
                          <div className="mt-1 text-xs text-muted-foreground">+{Math.round(r.priceUsd - r.costUsd)}</div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">
                          {dollar ? ars.format(arsPrice(r.priceUsd, dollar, rounding)) : "—"}
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              setRows((list) => list.filter((x) => x.id !== r.id));
                              setStories([]);
                            }}
                            aria-label="Quitar fila"
                          >
                            <Trash2 />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {rows.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>3. Historias de Instagram</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-2">
                <Label htmlFor="story_title">Título</Label>
                <Input id="story_title" value={title} maxLength={30} onChange={(e) => setTitle(e.target.value)} className="w-48" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="story_subtitle">Subtítulo (azul)</Label>
                <Input
                  id="story_subtitle"
                  value={subtitle}
                  maxLength={30}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="Ej. Usados premium"
                  className="w-48"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="story_warranty">Garantía (vacío = no se muestra)</Label>
                <Input
                  id="story_warranty"
                  value={warranty}
                  maxLength={60}
                  onChange={(e) => setWarranty(e.target.value)}
                  className="w-80"
                />
              </div>
              <Button onClick={generate} disabled={generating}>
                {generating ? <Loader2 className="animate-spin" /> : <ImagePlus />}
                {generating ? "Generando…" : "Generar historias"}
              </Button>
              <span className="text-sm text-muted-foreground">
                {selectedCount} {selectedCount === 1 ? "equipo elegido" : "equipos elegidos"} · 10 por historia.
              </span>
            </div>
            {stories.length > 0 && (
              <div className="flex flex-wrap gap-4">
                {stories.map((s, i) => (
                  <div key={s.url} className="space-y-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={s.url} alt={`Historia ${i + 1}`} className="h-[480px] w-[270px] rounded-lg border shadow" />
                    <Button variant="outline" size="sm" asChild className="w-full">
                      <a href={s.url} download={s.name}>
                        <Download />
                        Historia {i + 1} de {stories.length}
                      </a>
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
