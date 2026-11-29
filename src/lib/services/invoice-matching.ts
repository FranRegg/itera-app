export type MatchableArticle = { id: string; name: string };

function normalize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // saca acentos
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
}

/** % de palabras de `query` que aparecen en `candidate` (0 a 1). */
function wordOverlap(queryWords: string[], candidateWords: string[]): number {
  if (queryWords.length === 0) return 0;
  const candidateSet = new Set(candidateWords);
  const matches = queryWords.filter((w) => candidateSet.has(w)).length;
  return matches / queryWords.length;
}

const MATCH_THRESHOLD = 0.6;

/** Busca el artículo cuyo nombre se parece más a la descripción extraída de la factura. Null si ningún candidato supera el umbral. */
export function findBestArticleMatch(
  description: string,
  articles: MatchableArticle[]
): string | null {
  const queryWords = normalize(description);
  let bestId: string | null = null;
  let bestScore = 0;

  for (const article of articles) {
    const score = wordOverlap(queryWords, normalize(article.name));
    if (score > bestScore) {
      bestScore = score;
      bestId = article.id;
    }
  }

  return bestScore >= MATCH_THRESHOLD ? bestId : null;
}
