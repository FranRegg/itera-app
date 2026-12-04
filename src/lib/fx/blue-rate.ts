export type BlueQuote = { compra: number; venta: number };
export type BlueRate = BlueQuote & { date: string };

export type BlueSources = {
  /** Cotización blue del momento (null si no se pudo obtener). */
  current: () => Promise<BlueQuote | null>;
  /** Cierre blue de un día AAAA-MM-DD (null si ese día no hay dato). */
  historical: (date: string) => Promise<BlueQuote | null>;
};

/** Días hacia atrás que se prueban si la fecha no tiene cotización (feriados, fines de semana). */
const LOOKBACK_DAYS = 7;

export function previousDay(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function isValid(q: BlueQuote | null): q is BlueQuote {
  return q !== null && q.compra > 0 && q.venta > 0;
}

/**
 * Dólar blue para la fecha de un trabajo: hoy (o futuro) → la cotización actual;
 * un día pasado → el histórico de ese día o del último día anterior con dato.
 */
export async function findBlueRate(date: string, today: string, sources: BlueSources): Promise<BlueRate | null> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;

  let day = date;
  if (date >= today) {
    const current = await sources.current();
    if (isValid(current)) return { compra: current.compra, venta: current.venta, date: today };
    day = previousDay(today);
  }

  for (let i = 0; i < LOOKBACK_DAYS; i++) {
    const quote = await sources.historical(day);
    if (isValid(quote)) return { compra: quote.compra, venta: quote.venta, date: day };
    day = previousDay(day);
  }
  return null;
}
