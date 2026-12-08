import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { azioneSchema } from "@/lib/fdse";

/**
 * POST — comandi del conducente (art. 5 c.1 lett. d):
 * partenza | inizio | fine | arrivo | annulla.
 * Orari, transizioni, pseudonimizzazione e sigillo sono gestiti dalle
 * funzioni SQL, che usano l'orario del server.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });

  const parsed = azioneSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Dati non validi", dettagli: parsed.error.flatten().fieldErrors }, { status: 400 });
  }
  const a = parsed.data;

  const pos = a.azione !== "annulla"
    ? { p_id: id, p_lat: a.lat, p_lng: a.lng, p_accuratezza: a.accuratezza ?? null, p_indirizzo: null }
    : null;

  const { error } =
    a.azione === "partenza" ? await supabase.rpc("fdse_partenza", { ...pos, p_km: a.km, p_km_fonte: "dichiarato" })
    : a.azione === "inizio" ? await supabase.rpc("fdse_inizio_servizio", pos!)
    : a.azione === "fine" ? await supabase.rpc("fdse_fine_servizio", { ...pos, p_km: a.km ?? null, p_rientro: a.rientro })
    : a.azione === "arrivo" ? await supabase.rpc("fdse_arrivo", { ...pos, p_km: a.km })
    : await supabase.rpc("fdse_annulla", { p_id: id, p_motivo: a.motivo ?? null });

  if (error) {
    const status = error.message.includes("non trovato") ? 404 : 409;
    return NextResponse.json({ error: error.message }, { status });
  }
  return NextResponse.json({ ok: true });
}
