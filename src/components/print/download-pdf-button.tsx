"use client";

import { useState } from "react";
import { FileDown } from "lucide-react";
import { Button } from "@/components/ui/button";

const PX_TO_MM = 25.4 / 96;

/**
 * Descarga como PDF solo un pedazo de la hoja (el elemento con `targetId`),
 * en una página del tamaño justo de ese pedazo. Pensado para mandarlo por WhatsApp.
 */
export function DownloadPdfButton({
  targetId,
  filename,
  label = "Descargar PDF para el cliente",
  marginMm = 6,
}: {
  targetId: string;
  filename: string;
  label?: string;
  /** Margen blanco alrededor; 0 si el elemento ya trae el suyo (una hoja A4). */
  marginMm?: number;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    const node = document.getElementById(targetId);
    if (!node) return;
    setBusy(true);
    setError(null);
    try {
      const [{ toPng }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);
      // Sin margen ni sombra en la copia: una hoja centrada (mx-auto) se copia con
      // su margen en píxeles y el contenido queda fuera de la imagen.
      const png = await toPng(node, {
        pixelRatio: 3,
        backgroundColor: "#ffffff",
        style: { margin: "0", boxShadow: "none" },
      });

      const width = node.offsetWidth * PX_TO_MM;
      const height = node.offsetHeight * PX_TO_MM;
      const pageW = width + marginMm * 2;
      const pageH = height + marginMm * 2;
      const pdf = new jsPDF({
        unit: "mm",
        format: [pageW, pageH],
        orientation: pageW > pageH ? "landscape" : "portrait",
        compress: true,
      });
      pdf.addImage(png, "PNG", marginMm, marginMm, width, height);
      pdf.save(filename);
    } catch (e) {
      console.error(e);
      setError("No se pudo armar el PDF. Probá de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button onClick={download} disabled={busy}>
        <FileDown />
        {busy ? "Armando PDF…" : label}
      </Button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
}
