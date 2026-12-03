import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Refresca la sesión de Supabase en cada request y redirige a /login si no
 * hay usuario autenticado. Se usa desde src/proxy.ts (antes middleware.ts, renombrado en Next.js 16).
 */
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const { data } = await supabase.auth.getUser();

  const isAuthRoute = request.nextUrl.pathname.startsWith("/login");
  // /auth/* son los endpoints que procesan links de email (invitación,
  // reset de contraseña): deben poder correr sin sesión previa.
  const isAuthCallback = request.nextUrl.pathname.startsWith("/auth/");
  // "/" despacha del lado del cliente (ver src/app/page.tsx): ahí se procesa
  // el token de los links de invitación/reset antes de decidir a dónde ir.
  const isRootDispatch = request.nextUrl.pathname === "/";

  if (!data.user && !isAuthRoute && !isAuthCallback && !isRootDispatch) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (data.user && isAuthRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
