import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fogliCsv } from "@/lib/fdse";
import { caricaFogliCompleti, rispostaJson } from "@/lib/fdse-server";
import type { FoglioServizio } from "@/types";

/**
 * GET — esporta un foglio in formato aperto e non proprietario
 * (art. 5 c.1 lett. l): ?formato=json (default, con registro eventi e
 * catena di hash) oppure ?formato=csv. Dati in chiaro: solo per il titolare.
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const formato = new URL(req.url).searchParams.get("formato") ?? "json";
  if (formato !== "json" && formato !== "csv") {
    return NextResponse.json({ error: "Formato non supportato (json | csv)" }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const { data } = await supabase.from("fdse_fogli").select("*").eq("id", id).maybeSingle();
  if (!data) return NextResponse.json({ error: "Foglio non trovato" }, { status: 404 });

  const [completo] = await caricaFogliCompleti(supabase, [data as FoglioServizio]);
  await supabase.rpc("fdse_registra_accesso", { p_foglio: id, p_canale: "export" });

  const nome = completo.foglio.codice;
  if (formato === "csv") {
    return new Response(fogliCsv([completo.foglio]), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${nome}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }
  return rispostaJson([completo], nome);
}
