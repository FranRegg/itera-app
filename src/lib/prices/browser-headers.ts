/**
 * Encabezados de un Chrome común en Windows, en español de Argentina. Todos los pedidos a webs
 * de otras tiendas los usan, para que en sus registros se vean como una visita más y nunca
 * aparezca el nombre del negocio ni de una herramienta.
 */
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const ACCEPT_LANGUAGE = "es-AR,es;q=0.9,en;q=0.8";

/** Lo que pide un navegador al abrir una página. */
export const ACCEPT_PAGE =
  "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8";
/** Lo que pide la propia web de una tienda al cargar sus datos. */
export const ACCEPT_DATA = "application/json, text/plain, */*";

export function browserHeaders(accept: string, referer?: string): Record<string, string> {
  return {
    "User-Agent": BROWSER_USER_AGENT,
    Accept: accept,
    "Accept-Language": ACCEPT_LANGUAGE,
    ...(referer ? { Referer: referer } : {}),
  };
}
