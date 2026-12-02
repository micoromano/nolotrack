import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { azioneSchema } from "@/lib/fdse";

/**
 * POST — azioni di stato: avvia | chiudi | annulla.
 * Orari, transizioni e pseudonimizzazione sono gestiti dalle funzioni SQL
 * (fdse_avvia / fdse_chiudi / fdse_annulla), che usano l'orario del server.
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

  const { error } =
    a.azione === "avvia"
      ? await supabase.rpc("fdse_avvia", {
          p_id: id, p_lat: a.lat, p_lng: a.lng, p_accuratezza: a.accuratezza ?? null,
          p_indirizzo: null, p_km: a.km, p_km_fonte: "dichiarato",
        })
      : a.azione === "chiudi"
        ? await supabase.rpc("fdse_chiudi", {
            p_id: id, p_lat: a.lat, p_lng: a.lng, p_accuratezza: a.accuratezza ?? null,
            p_indirizzo: null, p_km: a.km,
          })
        : await supabase.rpc("fdse_annulla", { p_id: id, p_motivo: a.motivo ?? null });

  if (error) {
    const status = error.message.includes("non trovato") ? 404 : 409;
    return NextResponse.json({ error: error.message }, { status });
  }
  return NextResponse.json({ ok: true });
}
