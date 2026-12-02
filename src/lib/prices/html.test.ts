import { describe, expect, it } from "vitest";
import { extractStructuredPrice, htmlToText, normalizeSourceUrl, parseAmount } from "./html";

const UNION_PRODUCT = `<!DOCTYPE html><html><head><title>Batería | Uniontools</title>
<meta name="og:type" content="product"/>
<meta name="og:price:amount" content="31600"/>
<meta name="og:price:currency" content="ARS"/>
<meta name="product:price:amount" content="31600"/>
<meta name="product:price:currency" content="ARS"/>
<meta property="og:title" content="Batería AmpSentrix Core iPhone 13 sin flex | Repuesto"/>
</head><body><h1>Batería</h1></body></html>`;

describe("parseAmount", () => {
  it("entiende formatos de precio comunes", () => {
    expect(parseAmount("31600")).toBe(31600);
    expect(parseAmount("31600.00")).toBe(31600);
    expect(parseAmount("31.600,00")).toBe(31600);
    expect(parseAmount("$ 31.600")).toBe(31600);
    expect(parseAmount("24.99")).toBe(24.99);
    expect(parseAmount("1,234.50")).toBe(1234.5);
    expect(parseAmount(45)).toBe(45);
  });

  it("descarta lo que no es un precio", () => {
    expect(parseAmount("0")).toBeNull();
    expect(parseAmount("consultar")).toBeNull();
    expect(parseAmount(undefined)).toBeNull();
  });
});

describe("extractStructuredPrice", () => {
  it("lee las etiquetas de producto (UnionTools)", () => {
    expect(extractStructuredPrice(UNION_PRODUCT)).toEqual({
      name: "Batería AmpSentrix Core iPhone 13 sin flex | Repuesto",
      price: 31600,
      currency: "ARS",
    });
  });

  it("lee JSON-LD con @graph y offers en lista", () => {
    const html = `<html><head><title>Pantalla &amp; marco</title>
<script type="application/ld+json">{"@context":"https://schema.org","@graph":[
{"@type":"Organization","name":"X"},
{"@type":"Product","name":"Pantalla iPhone 12","offers":[{"@type":"Offer","price":"24.99","priceCurrency":"USD"}]}]}</script>
</head><body></body></html>`;
    expect(extractStructuredPrice(html)).toEqual({ name: "Pantalla iPhone 12", price: 24.99, currency: "USD" });
  });

  it("sin datos estructurados devuelve null", () => {
    expect(extractStructuredPrice("<html><head><title>Hola</title></head><body>$ 1.000</body></html>")).toBeNull();
  });
});

describe("htmlToText", () => {
  it("saca scripts, conserva los links como URL absoluta", () => {
    const html = `<html><head><title>x</title></head><body>
<script>var secreto = 1;</script>
<div><a href="/producto/bat-13"><img src="a.jpg"></a><h3>Batería iPhone 13</h3><span>$31.600,00</span></div>
<div><a href="/producto/bat-12">Batería iPhone 12</a> $29.000</div>
<a href="javascript:void(0)">Ver</a>
</body></html>`;
    const text = htmlToText(html, "https://www.uniontools.com.ar/productos?q=bat");
    expect(text).toContain("[https://www.uniontools.com.ar/producto/bat-13]");
    expect(text).toContain("Batería iPhone 12 [https://www.uniontools.com.ar/producto/bat-12] $29.000");
    expect(text).not.toContain("secreto");
    expect(text).not.toContain("javascript");
  });
});

describe("normalizeSourceUrl", () => {
  it("agrega https y saca el ancla", () => {
    expect(normalizeSourceUrl("www.uniontools.com.ar/")).toBe("https://www.uniontools.com.ar/");
    expect(normalizeSourceUrl(" https://x.com/a#b ")).toBe("https://x.com/a");
  });

  it("rechaza lo que no es un link web", () => {
    expect(normalizeSourceUrl("ftp://x.com/a")).toBeNull();
    expect(normalizeSourceUrl("")).toBeNull();
  });
});
