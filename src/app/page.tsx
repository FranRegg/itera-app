"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

/**
 * Página raíz: despacha según el caso.
 *
 * Sin SMTP propio configurado en Supabase, no se puede editar la plantilla
 * de los mails de auth (invitación, reset de contraseña) para usar el link
 * basado en `token_hash` (/auth/confirm). Esos mails siguen usando el link
 * "implícito" de Supabase: verifican el token en el dominio de Supabase y
 * redirigen acá con `#access_token=...&type=invite` en el hash de la URL.
 * El hash nunca llega al servidor (por eso el middleware no lo puede ver,
 * y por eso esta página existe fuera de la protección del middleware): lo
 * leemos acá, del lado del cliente, y fijamos la sesión antes de mandar al
 * usuario a elegir su contraseña.
 */
export default function RootPage() {
  const router = useRouter();
  const [status, setStatus] = useState<"checking" | "error">("checking");

  useEffect(() => {
    const supabase = createClient();

    async function dispatch() {
      const hash = window.location.hash.startsWith("#")
        ? window.location.hash.slice(1)
        : window.location.hash;
      const params = new URLSearchParams(hash);
      const access_token = params.get("access_token");
      const refresh_token = params.get("refresh_token");
      const type = params.get("type");

      if (access_token && refresh_token) {
        const { error } = await supabase.auth.setSession({ access_token, refresh_token });
        if (error) {
          setStatus("error");
          return;
        }
        router.replace(type === "recovery" ? "/set-password" : "/set-password");
        return;
      }

      const { data } = await supabase.auth.getUser();
      router.replace(data.user ? "/stock" : "/login");
    }

    dispatch();
  }, [router]);

  return (
    <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
      {status === "checking" ? "Cargando..." : "Link inválido o expirado. Volvé a /login."}
    </div>
  );
}
