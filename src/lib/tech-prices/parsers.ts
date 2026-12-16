import {
  configKey,
  NO_STORAGE_FAMILIES,
  normalizeModel,
  parseRamGb,
  parseScreen,
  parseStorageGb,
  type TechConfig,
  type TechFamily,
} from "./normalize";

export type OfferCondition = "new" | "used";
export type CompetitorOffer = { config: TechConfig; name: string; priceUsd: number; condition: OfferCondition };

function offer(
  family: TechFamily,
  rawName: string,
  storageGb: number | null,
  priceUsd: unknown,
  extra: { screen?: string | null; ramGb?: number | null; chip?: string | null } = {},
  condition: OfferCondition = "new",
): CompetitorOffer | null {
  const price = Number(priceUsd);
  if (NO_STORAGE_FAMILIES.includes(family)) storageGb = 0;
  if (storageGb === null || !Number.isFinite(price) || price <= 0) return null;
  const normalized = normalizeModel(family, rawName);
  let model = normalized.model;
  const screen = normalized.screen;
  // El chip va en el modelo (como en tu web: "iPad Air M4") solo para iPad o chips M.
  const chip = extra.chip?.toLowerCase().trim();
  if (chip && (family === "ipad" || /^m\d/.test(chip)) && !model.includes(chip)) {
    model = `${model} ${chip}`.trim();
  }
  return {
    config: {
      family,
      model,
      storageGb,
      screen: extra.screen ?? screen,
      ramGb: extra.ramGb ?? null,
    },
    name: rawName.replace(/\s+/g, " ").trim(),
    priceUsd: price,
    condition,
  };
}

const NORTE_FAMILY: Record<string, TechFamily> = { iphone: "iphone", ipad: "ipad", mac: "macbook", airpods: "airpods" };

/** iPhone Rosario Norte: /api/stock. Nuevos de iPhone, iPad, Mac y AirPods, y usados/open box de iPhone; sin versiones con celular. */
export function parseRosarioNorte(json: unknown): CompetitorOffer[] {
  const items = (json as { items?: Array<Record<string, unknown>> }).items ?? [];
  const result: CompetitorOffer[] = [];
  for (const i of items) {
    const family = NORTE_FAMILY[String(i.cat)];
    const fam = String(i.fam ?? "");
    const spec = String(i.spec ?? "");
    const condition: OfferCondition | null =
      i.cond === "nuevo" ? "new" : family === "iphone" && (i.cond === "usado" || i.cond === "openbox") ? "used" : null;
    if (!family || !condition || /cellular/i.test(fam)) continue;
    const o = offer(family, fam, parseStorageGb(spec), i.usd, { ramGb: parseRamGb(spec) }, condition);
    if (o) result.push({ ...o, name: `${fam} ${spec}`.trim() });
  }
  return result;
}

const IRC_FAMILY: Record<string, TechFamily> = {
  "iphone-nuevos": "iphone",
  "usados-premium": "iphone",
  ipad: "ipad",
  macbook: "macbook",
  samsung: "samsung",
  airpods: "airpods",
};

/** iRosarioCentro: /api/products. Con precio en USD; los usados premium y los marcados "[USADA]" son usados. */
export function parseIRosarioCentro(json: unknown): CompetitorOffer[] {
  const products = (json as { products?: Array<Record<string, unknown>> }).products ?? [];
  const result: CompetitorOffer[] = [];
  for (const p of products) {
    const family = IRC_FAMILY[String(p.category)];
    const raw = String(p.model ?? "");
    if (!family || p.priceUSD == null) continue;
    const used = p.category === "usados-premium" || p.condition === "Usado" || /\[usad[ao]\]/i.test(raw);
    const model = raw.replace(/\[usad[ao]\]/i, "").trim();
    const storage = Number(p.capacity);
    const o = offer(family, model, storage > 0 ? storage : null, p.priceUSD, {}, used ? "used" : "new");
    if (o) result.push(o);
  }
  return result;
}

const HUTEC_FAMILY: Array<[string, RegExp, TechFamily]> = [
  ["Celulares", /iphone/i, "iphone"],
  ["Tablets", /ipad/i, "ipad"],
  ["Notebooks", /macbook/i, "macbook"],
  ["Celulares", /galaxy|samsung/i, "samsung"],
  ["Audio", /airpods/i, "airpods"],
];

function field(block: string, name: string): string | null {
  const m = block.match(new RegExp(`\\n\\s*${name}:\\s*(.+?),?\\s*\\n`));
  return m ? m[1].trim() : null;
}

function stringField(block: string, name: string): string {
  const raw = field(block, name);
  const m = raw?.match(/^"((?:[^"\\]|\\.)*)"/);
  return m ? JSON.parse(`"${m[1]}"`) : "";
}

/**
 * Hutec: /productos.js (archivo de contenido JS). Se lee como TEXTO, nunca se ejecuta:
 * se parte en bloques { ... } y se extraen los campos con expresiones regulares.
 */
export function parseHutec(raw: string): CompetitorOffer[] {
  // Acepta saltos de línea de Windows (CRLF) además de los de Unix.
  const text = raw.replace(/\r\n?/g, "\n");
  const start = text.indexOf("const PRODUCTOS");
  if (start < 0) return [];
  const blocks = text.slice(start).match(/\n {2}\{\n[\s\S]*?\n {2}\}/g) ?? [];
  const result: CompetitorOffer[] = [];
  for (const raw of blocks) {
    const block = `${raw}\n`;
    const nombre = stringField(block, "nombre");
    const categoria = stringField(block, "categoria");
    const etiqueta = stringField(block, "etiqueta");
    const family = HUTEC_FAMILY.find(([cat, re]) => cat === categoria && re.test(nombre))?.[2];
    if (!family || /proximamente/i.test(etiqueta)) continue;
    const condition: OfferCondition = /usado/i.test(etiqueta) ? "used" : "new";

    let ejes: Array<{ que: string; valores: string[] }> = [];
    try {
      ejes = JSON.parse(field(block, "ejes") ?? "[]");
    } catch {
      continue;
    }
    const eje = (que: string) => ejes.find((e) => e.que === que)?.valores[0] ?? "";
    const precio = field(block, "precioUsd");
    // En AirPods la versión dice si tiene cancelación de ruido ("Con cancelación de ruido").
    const modelName = family === "airpods" ? `${nombre} ${eje("Versión")}` : nombre;
    const o = offer(family, modelName, parseStorageGb(eje("Almacenamiento")), precio === "null" ? null : precio, {
      screen: parseScreen(eje("Pantalla")),
      ramGb: parseRamGb(eje("Memoria")) ?? parseStorageGb(eje("Memoria")),
      chip: eje("Procesador") || null,
    }, condition);
    if (o) result.push(o);
  }
  return result;
}

const decodeEntities = (s: string) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&amp;/g, "&");

/** Modelo de iPad de Star con el formato de las otras tiendas ("air m4", "11 a16", "mini"). */
function starIpadModel(title: string, screen: string | null): string | null {
  const line = title.match(/^\s*ipad\s+(air|pro|mini)\b/i)?.[1].toLowerCase() ?? null;
  const chip = title.match(/\b(m\d|a\d{2}(?:\s+pro)?)\b/i)?.[1].toLowerCase().replace(/\s+/g, " ") ?? null;
  if (line) return chip ? `${line} ${chip}` : line;
  // iPad común: las otras tiendas lo nombran por la pantalla ("iPad 11" → "11 a16").
  return screen ? `${screen}${chip ? ` ${chip}` : ""}` : null;
}

/**
 * Star Computación: listados HTML de categoría (precios en pesos). Se toman título y precio de
 * cada tarjeta y se pasan a dólares con `arsPerUsd`. Solo iPhone e iPad nuevos: en los MacBook el
 * título no dice almacenamiento ni RAM, así que no se pueden comparar.
 */
export function parseStar(html: string, arsPerUsd: number): CompetitorOffer[] {
  const cards = html.matchAll(/<div class="title">([^<]*)<\/div>\s*<div class="price">([^<]*)<\/div>/g);
  const result: CompetitorOffer[] = [];
  for (const [, rawTitle, rawPrice] of cards) {
    const title = decodeEntities(rawTitle).replace(/\s+/g, " ").trim();
    const ars = Number(rawPrice.match(/ARS\s*([\d.]+)/i)?.[1].replace(/\./g, ""));
    if (!Number.isFinite(ars) || ars <= 0 || /usad|reacondicionad|open\s*box|refurb/i.test(title)) continue;
    const usd = Math.round(ars / arsPerUsd);

    const iphone = title.match(/^\s*iphone\s+(.+?)\s+(?:de\s+)?(\d+(?:\.\d+)?\s*(?:gb|tb))\b/i);
    if (iphone) {
      const o = offer("iphone", `iPhone ${iphone[1]}`, parseStorageGb(iphone[2]), usd);
      if (o) result.push({ ...o, name: title });
      continue;
    }
    if (/^\s*ipad\b/i.test(title) && !/cellular|wi-?fi\s*\+|\b5g\b|\blte\b/i.test(title)) {
      const screen = parseScreen(title);
      const model = starIpadModel(title, screen);
      if (!model) continue;
      const o = offer("ipad", model, parseStorageGb(title), usd, { screen });
      if (o) result.push({ ...o, name: title });
    }
  }
  return result;
}

/** Una oferta por configuración (clave + pantalla + RAM + condición): la más barata. */
export function cheapestByConfig(offers: CompetitorOffer[]): CompetitorOffer[] {
  const best = new Map<string, CompetitorOffer>();
  for (const o of offers) {
    const id = `${configKey(o.config)}|${o.config.screen ?? ""}|${o.config.ramGb ?? ""}|${o.condition}`;
    const current = best.get(id);
    if (!current || o.priceUsd < current.priceUsd) best.set(id, o);
  }
  return [...best.values()];
}
