import { describe, expect, it } from "vitest";
import { lowestMatch, matchOffers, type StoredOffer } from "./match";
import type { TechConfig } from "./normalize";

const offer = (o: Partial<StoredOffer>): StoredOffer => ({
  store: "hutec",
  key: "macbook|air m5|512",
  screen: null,
  ram_gb: null,
  name: "x",
  price_usd: 1000,
  ...o,
});

describe("matchOffers", () => {
  const ours: TechConfig = { family: "macbook", model: "air m5", storageGb: 512, screen: "13", ramGb: null };

  it("empareja por clave y pantalla; ignora otras pantallas y almacenamientos", () => {
    const m = matchOffers(ours, [
      offer({ store: "hutec", screen: "13", ram_gb: 16, price_usd: 1590, name: "MacBook Air" }),
      offer({ store: "hutec", screen: "15", ram_gb: 16, price_usd: 1800 }),
      offer({ store: "rosario_norte", key: "macbook|air m5|1024", screen: "13", price_usd: 1700 }),
      offer({ store: "irosariocentro", screen: "13", price_usd: 1420, name: "Air M5 13\"" }),
    ]);
    expect(m).toEqual({
      hutec: { name: "MacBook Air", priceUsd: 1590 },
      irosariocentro: { name: "Air M5 13\"", priceUsd: 1420 },
    });
    expect(lowestMatch(m)).toBe(1420);
  });

  it("si tu producto no tiene RAM, toma la más barata de la tienda", () => {
    const m = matchOffers(ours, [
      offer({ screen: "13", ram_gb: 16, price_usd: 1590 }),
      offer({ screen: "13", ram_gb: 24, price_usd: 2100 }),
    ]);
    expect(m.hutec?.priceUsd).toBe(1590);
  });

  it("sin coincidencias", () => {
    expect(lowestMatch(matchOffers(ours, []))).toBeNull();
  });
});
