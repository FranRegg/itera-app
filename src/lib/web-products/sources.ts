// Página de un producto en apple.com (con o sin región, ej. /ar/), sin subpáginas.
const APPLE_PRODUCT = /^(https?:\/\/(?:www\.)?apple\.com\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?[a-z0-9-]+\/?)(?:[?#].*)?$/i;

/**
 * Páginas a leer para un link: el link y, si es la presentación de un producto de apple.com,
 * también su página de especificaciones (ahí están capacidades y colores).
 */
export function pagesFor(url: string): string[] {
  const m = url.trim().match(APPLE_PRODUCT);
  if (!m) return [url.trim()];
  const base = m[1].endsWith("/") ? m[1] : `${m[1]}/`;
  return [url.trim(), `${base}specs/`];
}
