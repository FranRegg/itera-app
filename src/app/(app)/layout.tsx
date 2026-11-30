import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { logoutAction } from "@/app/(auth)/login/actions";
import { Button } from "@/components/ui/button";
import { SyncStatusProvider } from "@/components/layout/sync-status-context";
import { HeaderLogo } from "@/components/layout/header-logo";

const NAV_ITEMS = [
  { href: "/stock", label: "Stock" },
  { href: "/facturas", label: "Facturas" },
  { href: "/trabajos", label: "Trabajos" },
  { href: "/finanzas", label: "Finanzas" },
  { href: "/recomendaciones", label: "Recomendaciones" },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();

  return (
    <SyncStatusProvider>
      <div className="min-h-screen bg-muted/20">
        <header className="border-b bg-background">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
            <div className="flex items-center gap-6">
              <div className="flex items-center gap-2">
                <HeaderLogo />
                <span className="font-semibold">ITera</span>
              </div>
              <nav className="hidden items-center gap-4 text-sm sm:flex">
                {NAV_ITEMS.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="text-muted-foreground transition-colors hover:text-foreground"
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>
            </div>
            <div className="flex items-center gap-3">
              <span className="hidden text-sm text-muted-foreground sm:inline">
                {data.user?.email}
              </span>
              <form action={logoutAction}>
                <Button type="submit" variant="outline" size="sm">
                  Salir
                </Button>
              </form>
            </div>
          </div>
          <nav className="flex items-center gap-4 overflow-x-auto px-4 py-2 text-sm sm:hidden">
            {NAV_ITEMS.map((item) => (
              <Link key={item.href} href={item.href} className="text-muted-foreground">
                {item.label}
              </Link>
            ))}
          </nav>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
      </div>
    </SyncStatusProvider>
  );
}
