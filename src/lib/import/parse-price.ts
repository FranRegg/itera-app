export type ParsedPrice = { amount: number; currency: "ARS" | "USD" } | null;

export function parsePrice(raw: string | number): ParsedPrice {
  if (typeof raw === "number") {
    if (Number.isNaN(raw)) return null;
    return { amount: raw, currency: "ARS" };
  }

  const text = raw.trim();
  if (!text) return null;

  const lower = text.toLowerCase();
  const usdIndex = lower.indexOf("usd");

  if (usdIndex !== -1) {
    const before = text.slice(0, usdIndex);
    if (/\d\s*-\s*\d/.test(before)) return null; // rango ambiguo, ej. "40-45"
    const match = before.match(/(\d+(?:[.,]\d+)?)/);
    if (!match) return null;
    const amount = Number(match[1].replace(",", "."));
    if (Number.isNaN(amount)) return null;
    return { amount, currency: "USD" };
  }

  const cleaned = text.replace(/[^0-9.,]/g, "");
  if (!cleaned) return null;
  const amount = Number(cleaned.replace(/,/g, ""));
  if (Number.isNaN(amount)) return null;
  return { amount, currency: "ARS" };
}
