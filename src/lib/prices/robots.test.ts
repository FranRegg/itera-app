import { describe, expect, it } from "vitest";
import { isAllowedByRobots } from "./robots";

const UNION_ROBOTS = `User-agent: *
Content-Signal: search=yes, ai-input=yes, ai-train=no
Allow: /
Disallow: /api/
Disallow: /admin/
Disallow: /cuenta/
Disallow: /checkout
Disallow: /carrito
Disallow: /pedido-ok

Sitemap: https://www.uniontools.com.ar/sitemap.xml`;

describe("isAllowedByRobots", () => {
  it("UnionTools: productos y búsquedas sí, carrito y api no", () => {
    expect(isAllowedByRobots(UNION_ROBOTS, "/producto/bateria-ampsentrix-core-iphone-13")).toBe(true);
    expect(isAllowedByRobots(UNION_ROBOTS, "/productos?q=ampsentrix")).toBe(true);
    expect(isAllowedByRobots(UNION_ROBOTS, "/carrito")).toBe(false);
    expect(isAllowedByRobots(UNION_ROBOTS, "/checkout/paso-1")).toBe(false);
    expect(isAllowedByRobots(UNION_ROBOTS, "/api/precios")).toBe(false);
  });

  it("sin robots.txt o sin reglas para todos, se permite", () => {
    expect(isAllowedByRobots("", "/x")).toBe(true);
    expect(isAllowedByRobots("User-agent: Googlebot\nDisallow: /", "/x")).toBe(true);
  });

  it("gana la regla más específica", () => {
    const robots = "User-agent: *\nDisallow: /tienda\nAllow: /tienda/ofertas";
    expect(isAllowedByRobots(robots, "/tienda/ofertas/bateria")).toBe(true);
    expect(isAllowedByRobots(robots, "/tienda/otro")).toBe(false);
  });

  it("entiende * y $", () => {
    const robots = "User-agent: *\nDisallow: /*.pdf$";
    expect(isAllowedByRobots(robots, "/a/lista.pdf")).toBe(false);
    expect(isAllowedByRobots(robots, "/a/lista.pdf?x=1")).toBe(true);
  });
});
