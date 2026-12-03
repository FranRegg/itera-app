import { Search } from "lucide-react";

/** Buscador de los filtros GET: input con ícono de lupa. */
export function SearchField({
  name = "q",
  placeholder,
  defaultValue,
}: {
  name?: string;
  placeholder: string;
  defaultValue?: string;
}) {
  return (
    <div className="relative w-full max-w-sm">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        name={name}
        placeholder={placeholder}
        defaultValue={defaultValue}
        className="h-9 w-full rounded-lg border border-input bg-card pr-3 pl-9 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
      />
    </div>
  );
}
