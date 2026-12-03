"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintButton() {
  return (
    <div className="no-print mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3">
      <span className="text-sm text-slate-500">Para PDF, elegí “Guardar como PDF” en el destino de la impresión.</span>
      <Button onClick={() => window.print()}>
        <Printer />
        Imprimir
      </Button>
    </div>
  );
}
