import { createClient } from "@/lib/supabase/server";
import { logoutAction } from "@/app/(auth)/login/actions";
import { Button } from "@/components/ui/button";
import { SyncStatusProvider } from "@/components/layout/sync-status-context";
import { HeaderLogo } from "@/components/layout/header-logo";
import { MainNav } from "@/components/layout/main-nav";
import { AutoPriceRunner } from "@/components/layout/auto-price-runner";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();

  return (
    <SyncStatusProvider>
      <AutoPriceRunner />
      <div className="min-h-screen bg-background">
        <header className="border-b bg-card">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
            <div className="flex items-center gap-6">
              <HeaderLogo />
              <MainNav className="hidden sm:flex" />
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
          <MainNav className="flex overflow-x-auto px-4 pb-2 sm:hidden" />
        </header>
        <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
      </div>
    </SyncStatusProvider>
  );
}
