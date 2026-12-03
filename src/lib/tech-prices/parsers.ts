import {
  configKey,
  normalizeModel,
  parseRamGb,
  parseScreen,
  parseStorageGb,
  type TechConfig,
  type TechFamily,
} from "./normalize";

export type CompetitorOffer = { config: TechConfig; name: string; priceUsd: number };

function offer(
  family: TechFamily,
  rawName: string,
  storageGb: number | null,
  priceUsd: unknown,
  extra: { screen?: string | null; ramGb?: number | null; chip?: string | null } = {},
): CompetitorOffer | null {
  const price = Number(priceUsd);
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
  };
}

const NORTE_FAMILY: Record<string, TechFamily> = { iphone: "iphone", ipad: "ipad", mac: "macbook" };

/** iPhone Rosario Norte: /api/stock. Solo nuevos de iPhone, iPad y Mac, sin versiones con celular. */
export function parseRosarioNorte(json: unknown): CompetitorOffer[] {
  const items = (json as { items?: Array<Record<string, unknown>> }).items ?? [];
  const result: CompetitorOffer[] = [];
  for (const i of items) {
    const family = NORTE_FAMILY[String(i.cat)];
    const fam = String(i.fam ?? "");
    const spec = String(i.spec ?? "");
    if (!family || i.cond !== "nuevo" || /cellular/i.test(fam)) continue;
    const o = offer(family, fam, parseStorageGb(spec), i.usd, { ramGb: parseRamGb(spec) });
    if (o) result.push({ ...o, name: `${fam} ${spec}`.trim() });
  }
  return result;
}

const IRC_FAMILY: Record<string, TechFamily> = {
  "iphone-nuevos": "iphone",
  ipad: "ipad",
  macbook: "macbook",
};

/** iRosarioCentro: /api/products. Solo nuevos con precio en USD; descarta los marcados "[USADA]". */
export function parseIRosarioCentro(json: unknown): CompetitorOffer[] {
  const products = (json as { products?: Array<Record<string, unknown>> }).products ?? [];
  const result: CompetitorOffer[] = [];
  for (const p of products) {
    const family = IRC_FAMILY[String(p.category)];
    const model = String(p.model ?? "");
    if (!family || p.condition !== "Nuevo" || p.priceUSD == null || /usad/i.test(model)) continue;
    const storage = Number(p.capacity);
    const o = offer(family, model, storage > 0 ? storage : null, p.priceUSD);
    if (o) result.push(o);
  }
  return result;
}

const HUTEC_FAMILY: Array<[string, RegExp, TechFamily]> = [
  ["Celulares", /iphone/i, "iphone"],
  ["Tablets", /ipad/i, "ipad"],
  ["Notebooks", /macbook/i, "macbook"],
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
    if (!family || /usado|proximamente/i.test(etiqueta)) continue;

    let ejes: Array<{ que: string; valores: string[] }> = [];
    try {
      ejes = JSON.parse(field(block, "ejes") ?? "[]");
    } catch {
      continue;
    }
    const eje = (que: string) => ejes.find((e) => e.que === que)?.valores[0] ?? "";
    const precio = field(block, "precioUsd");
    const o = offer(family, nombre, parseStorageGb(eje("Almacenamiento")), precio === "null" ? null : precio, {
      screen: parseScreen(eje("Pantalla")),
      ramGb: parseRamGb(eje("Memoria")) ?? parseStorageGb(eje("Memoria")),
      chip: eje("Procesador") || null,
    });
    if (o) result.push(o);
  }
  return result;
}

/** Una oferta por configuración (clave + pantalla + RAM): la más barata. */
export function cheapestByConfig(offers: CompetitorOffer[]): CompetitorOffer[] {
  const best = new Map<string, CompetitorOffer>();
  for (const o of offers) {
    const id = `${configKey(o.config)}|${o.config.screen ?? ""}|${o.config.ramGb ?? ""}`;
    const current = best.get(id);
    if (!current || o.priceUsd < current.priceUsd) best.set(id, o);
  }
  return [...best.values()];
}
