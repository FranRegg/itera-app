import { type EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Procesa los links de los mails de Supabase (invitación, reset de
 * contraseña, etc). El template de mail apunta acá con `token_hash` + `type`
 * en vez de al dominio de Supabase, para que la sesión quede seteada en
 * nuestras propias cookies antes de mandar al usuario a fijar su contraseña.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const token_hash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = searchParams.get("next") ?? "/set-password";

  if (token_hash && type) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash });
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(
    `${origin}/login?error=${encodeURIComponent("El link del mail es inválido o expiró. Pedí que te reenvíen la invitación.")}`
  );
}
