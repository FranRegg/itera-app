"use client";

import type { ComponentProps } from "react";

/** Select que envía su formulario apenas se elige una opción (sin tocar "Filtrar"). */
export function AutoSubmitSelect(props: ComponentProps<"select">) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}
