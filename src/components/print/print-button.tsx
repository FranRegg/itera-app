"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Barra de arriba de una hoja: imprimir y, si se pasa, otras acciones (van primero). */
export function PrintButton({ children }: { children?: React.ReactNode }) {
  return (
    <div className="no-print mx-auto mb-4 flex max-w-[210mm] items-start justify-between gap-3">
      <span className="text-sm text-slate-500">Para PDF, elegí “Guardar como PDF” en el destino de la impresión.</span>
      <div className="flex items-start gap-2">
        {children}
        <Button variant={children ? "outline" : "default"} onClick={() => window.print()}>
          <Printer />
          Imprimir
        </Button>
      </div>
    </div>
  );
}
