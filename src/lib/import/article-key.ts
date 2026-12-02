/**
 * Clave para agrupar filas del Excel en un mismo artículo: el nombre sin
 * mayúsculas, acentos ni espacios de más. Tiene que ser igualdad exacta:
 * nombres como "Templado 21D iphone 14 Pro" y "... 14 Pro Max" comparten casi
 * todas las palabras y son productos distintos, así que un parecido difuso
 * los mezcla y suma su stock.
 */
export function articleKey(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
