"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

/** Código de desbloqueo oculto hasta que se pide verlo. */
export function UnlockCode({ code }: { code: string }) {
  const [show, setShow] = useState(false);
  return (
    <span className="inline-flex items-center gap-2">
      <span className="font-mono">{show ? code : "••••••"}</span>
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        className="text-muted-foreground hover:text-foreground"
        aria-label={show ? "Ocultar código" : "Mostrar código"}
      >
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </span>
  );
}
