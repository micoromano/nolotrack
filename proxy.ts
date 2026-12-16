import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { statoMfa } from "@/lib/auth-admin";
import { creaFetchConRiprova, erroreServizioAuth } from "@/lib/salute-supabase";

const PUBLIC_PATHS = new Set(["/", "/privacy", "/termini", "/eliminazione-account", "/non-disponibile"]);

const fetchSupabase = creaFetchConRiprova();

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;

  // Verifica pubblica FDSE per gli organi di controllo (accesso con token)
  if (PUBLIC_PATHS.has(pathname) || pathname.startsWith("/fdse/verifica/")) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: fetchSupabase },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const { data: { user }, error } = await supabase.auth.getUser();

  // Supabase non risponde (es. 526 durante il risveglio dall'ibernazione): non è un logout,
  // quindi niente redirect al login ma la pagina di cortesia, che avvisa e permette di riprovare.
  if (error && erroreServizioAuth(error)) {
    const url = new URL("/non-disponibile", request.url);
    url.searchParams.set("next", pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }

  const isAuthPage = pathname.startsWith("/login");

  if (!user && !isAuthPage) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (user && isAuthPage) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  // Verifica in due passaggi: obbligatoria per gli admin e per chiunque
  // l'abbia attivata. La pagina /mfa resta raggiungibile per completarla.
  if (user && pathname.startsWith("/dashboard")) {
    const esito = await statoMfa(supabase);
    if (esito.stato !== "ok") {
      const url = new URL("/mfa", request.url);
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
  }

  return supabaseResponse;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api|auth|robots.txt|sitemap.xml).*)",
  ],
};
