export type TechFamily = "iphone" | "ipad" | "macbook" | "samsung" | "airpods";

/** Familias que no tienen almacenamiento: van con storageGb 0. */
export const NO_STORAGE_FAMILIES: readonly TechFamily[] = ["airpods"];

/** Configuración comparable entre tiendas (sin color). Pantalla y RAM solo si se conocen. */
export type TechConfig = {
  family: TechFamily;
  model: string;
  storageGb: number;
  screen: string | null;
  ramGb: number | null;
};

/** Primer almacenamiento del texto en GB ("1 TB" → 1024). */
export function parseStorageGb(text: string): number | null {
  const m = text.match(/(\d+(?:\.\d+)?)\s*(GB|TB)/i);
  if (!m) return null;
  const n = Number(m[1]);
  return m[2].toUpperCase() === "TB" ? n * 1024 : n;
}

/** RAM del texto ("16 GB de RAM") o de un atributo numérico solo ("16"). */
export function parseRamGb(text: string): number | null {
  const m = text.match(/(\d+)\s*GB\s*(?:de\s*)?RAM/i);
  if (m) return Number(m[1]);
  return /^\s*\d+\s*$/.test(text) ? Number(text.trim()) : null;
}

// Comillas de pulgadas que usan las distintas tiendas: " '' ″ ” “
const INCH = `(?:"|''|″|”|“)`;
const SCREEN_RE = new RegExp(`(\\d{1,2}(?:[.,]\\d)?)\\s*${INCH}`);

const wholeInches = (n: string) => String(Math.trunc(Number(n.replace(",", "."))));

/**
 * Pantalla en pulgadas enteras ("13,6″" → "13"): las tiendas mezclan el tamaño comercial
 * (13", 15") con el exacto (13,6", 15,3"). Un número suelto solo cuenta si es valor de atributo.
 */
export function parseScreen(text: string, opts: { attribute?: boolean } = {}): string | null {
  const m = text.match(SCREEN_RE);
  if (m) return wholeInches(m[1]);
  const bare = text.match(/^\s*(\d{1,2}(?:[.,]\d)?)\s*$/);
  if (opts.attribute && bare) return wholeInches(bare[1]);
  return null;
}

const FAMILY_WORDS: Record<TechFamily, RegExp> = {
  iphone: /\biphone\b/g,
  ipad: /\bipad\b/g,
  macbook: /\bmac\s*book\b/g,
  samsung: /\b(?:samsung|galaxy)\b/g,
  airpods: /\bairpods\b/g,
};

/** Ajustes propios de cada familia sobre el nombre ya en minúsculas y sin la palabra de la familia. */
const FAMILY_TWEAKS: Partial<Record<TechFamily, (s: string) => string>> = {
  // "S26 +" / "S26+" / "S26 Plus" son el mismo; el "5G" no distingue modelos.
  samsung: (s) => s.replace(/\s*\+/g, " plus").replace(/\b5g\b/g, " "),
  airpods: (s) => {
    s = s.normalize("NFD").replace(/[̀-ͯ]/g, "");
    s = s.replace(/\bsin cancelacion(?: de (?:ruido|sonido))?/g, " ");
    s = s.replace(/\b(?:con )?(?:cancelacion(?: de)? (?:ruido|sonido)|anc)\b/g, " anc ");
    // Los Pro y los Max siempre tienen cancelación: no es lo que los distingue.
    if (/\b(?:pro|max)\b/.test(s)) s = s.replace(/\banc\b/g, " ");
    return s;
  },
};

// Mismo producto con nombres distintos según la tienda (clave: "familia|modelo").
const ALIASES: Record<string, string> = {
  "iphone|17 air": "air",
  "ipad|11": "11 a16",
};

/** Modelo normalizado (minúsculas, sin familia, almacenamiento, paréntesis ni pantalla) y la pantalla aparte. */
export function normalizeModel(
  family: TechFamily,
  rawName: string,
): { model: string; screen: string | null } {
  const screen = parseScreen(rawName);
  let s = rawName.toLowerCase();
  s = s.replace(new RegExp(SCREEN_RE.source, "g"), " ");
  s = s.replace(/\((?:wi-?fi[^)]*)\)/g, " ");
  s = s.replace(/[()]/g, " ");
  // "11ª generación" → "11"
  s = s.replace(/(\d+)\s*ª/g, "$1").replace(/\b(?:generaci[oó]n|gen)(?=\s|$)/g, " ");
  s = s.replace(/\d+(?:\.\d+)?\s*(?:gb|tb)\b/g, " ");
  s = s.replace(FAMILY_WORDS[family], " ");
  s = s.replace(/\bapple\b/g, " ");
  s = FAMILY_TWEAKS[family]?.(s) ?? s;
  s = s.replace(/\s+/g, " ").trim();
  return { model: ALIASES[`${family}|${s}`] ?? s, screen };
}

/** Clave de agrupación/búsqueda: familia, modelo y almacenamiento (pantalla y RAM se comparan aparte). */
export function configKey(c: Pick<TechConfig, "family" | "model" | "storageGb">): string {
  return `${c.family}|${c.model}|${c.storageGb}`;
}

/** Misma configuración: misma clave y, si los dos la informan, misma pantalla y RAM. */
export function sameConfig(a: TechConfig, b: TechConfig): boolean {
  if (configKey(a) !== configKey(b)) return false;
  if (a.screen !== null && b.screen !== null && a.screen !== b.screen) return false;
  if (a.ramGb !== null && b.ramGb !== null && a.ramGb !== b.ramGb) return false;
  return true;
}
