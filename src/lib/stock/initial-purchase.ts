import type { Currency } from "@/lib/supabase/types";

export type InitialPurchase = { quantity: number; unit_price: number; currency: Currency };

/**
 * Compra con la que se da de alta un artículo. Sin cantidad (o 0) no hay compra.
 * Con cantidad, el precio es obligatorio: sin él no se sabe el costo.
 */
export function parseInitialPurchase(input: {
  quantity: string;
  unitPrice: string;
  currency: string;
}): InitialPurchase | null {
  const quantityText = input.quantity.trim();
  if (quantityText === "" || Number(quantityText) === 0) return null;

  const quantity = Number(quantityText);
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new Error("La cantidad tiene que ser un número entero mayor a 0");
  }

  const priceText = input.unitPrice.trim().replace(",", ".");
  if (priceText === "") throw new Error("Cargá el precio de compra por unidad");
  const unit_price = Number(priceText);
  if (!Number.isFinite(unit_price) || unit_price <= 0) {
    throw new Error("El precio de compra tiene que ser mayor a 0");
  }

  if (input.currency !== "ARS" && input.currency !== "USD") {
    throw new Error("Elegí la moneda del precio de compra");
  }
  return { quantity, unit_price, currency: input.currency };
}
