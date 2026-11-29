import { describe, expect, it } from "vitest";
import { findBestArticleMatch } from "./invoice-matching";

const articles = [
  { id: "1", name: "Batería autoprogramable iPhone 12" },
  { id: "2", name: "Batería autoprogramable iPhone 13" },
  { id: "3", name: "Pantalla iPhone 12" },
];

describe("findBestArticleMatch", () => {
  it("encuentra el match exacto (insensible a mayúsculas)", () => {
    const result = findBestArticleMatch("batería autoprogramable iphone 12", articles);
    expect(result).toBe("1");
  });

  it("encuentra el match más parecido entre varios candidatos similares", () => {
    const result = findBestArticleMatch("Bateria autoprogramable iPhone 13 original", articles);
    expect(result).toBe("2");
  });

  it("devuelve null si no hay ningún candidato razonable", () => {
    const result = findBestArticleMatch("Cable Lightning 1 metro", articles);
    expect(result).toBeNull();
  });

  it("devuelve null con lista de artículos vacía", () => {
    const result = findBestArticleMatch("Cualquier cosa", []);
    expect(result).toBeNull();
  });
});
