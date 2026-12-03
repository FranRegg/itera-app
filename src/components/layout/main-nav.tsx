"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  FileSpreadsheet,
  FileText,
  Lightbulb,
  Package,
  Tag,
  Wallet,
  Wrench,
} from "lucide-react";
import { isNavActive } from "@/lib/nav-active";
import { cn } from "@/lib/utils";

// Los ítems viven acá (y no en el layout) porque los íconos son componentes
// y no se pueden pasar como props desde un server component.
const NAV_ITEMS = [
  { href: "/stock", label: "Stock", icon: Package },
  { href: "/facturas", label: "Facturas", icon: FileText },
  { href: "/trabajos", label: "Trabajos", icon: Wrench },
  { href: "/finanzas", label: "Finanzas", icon: Wallet },
  { href: "/recomendaciones", label: "Recomendaciones", icon: Lightbulb },
  { href: "/precios", label: "Precios", icon: Tag },
  { href: "/importar-excel", label: "Importar Excel", icon: FileSpreadsheet },
];

export function MainNav({ className }: { className?: string }) {
  const pathname = usePathname();

  return (
    <nav className={cn("items-center gap-1 text-sm", className)}>
      {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
        const active = isNavActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 transition-colors",
              active
                ? "bg-accent font-semibold text-accent-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <Icon className="size-4" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
