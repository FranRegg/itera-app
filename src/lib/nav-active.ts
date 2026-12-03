/** Un ítem del menú está activo en su ruta y en cualquier subruta. */
export function isNavActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
