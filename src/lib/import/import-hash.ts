/**
 * Hash corto y determinístico (cyrb53, no criptográfico) para identificar una
 * fila del Excel entre importaciones. Corre igual en el navegador y en Node.
 */
function cyrb53(str: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * Asigna un import_hash a cada fila a partir de su clave (los datos ORIGINALES
 * del Excel, no los editados en la revisión). Las filas con clave repetida se
 * distinguen por su número de aparición, así dos compras idénticas el mismo
 * día no se pisan, y el hash no cambia si se agregan filas en otro lugar.
 */
export function withImportHashes(prefix: "stock" | "job", keys: string[]): string[] {
  const seen = new Map<string, number>();
  return keys.map((key) => {
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return `${prefix}:${cyrb53(`${key}#${n}`)}`;
  });
}
