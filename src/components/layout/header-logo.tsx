"use client";

import Image from "next/image";
import { useSyncStatus } from "./sync-status-context";

/**
 * Logo del header. La flecha y el texto "ITera" vienen fusionados en un
 * único PNG (sin capas separadas), así que animamos el logo completo en vez
 * de solo la flecha: gira mientras algo está sincronizando (WooCommerce,
 * extracción de factura con Gemini) y se tiñe de rojo si la última
 * operación terminó en error.
 */
export function HeaderLogo() {
  const { status } = useSyncStatus();

  return (
    <Image
      src="/logo.png"
      alt="ITera"
      width={36}
      height={36}
      priority
      className={[
        "h-9 w-9 object-contain transition-[filter] duration-300",
        status === "syncing" ? "animate-spin" : "",
        status === "error" ? "[filter:hue-rotate(150deg)_saturate(4)]" : "",
      ].join(" ")}
    />
  );
}
