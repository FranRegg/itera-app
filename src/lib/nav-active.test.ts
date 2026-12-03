import { describe, expect, it } from "vitest";
import { isNavActive } from "./nav-active";

describe("isNavActive", () => {
  it("activa la ruta exacta", () => {
    expect(isNavActive("/trabajos", "/trabajos")).toBe(true);
  });
  it("activa subrutas", () => {
    expect(isNavActive("/trabajos/123/editar", "/trabajos")).toBe(true);
  });
  it("no activa rutas que solo comparten prefijo de texto", () => {
    expect(isNavActive("/stockeo", "/stock")).toBe(false);
  });
  it("no activa otra sección", () => {
    expect(isNavActive("/stock", "/trabajos")).toBe(false);
  });
});
