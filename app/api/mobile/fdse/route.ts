import { NextResponse } from "next/server";
import { clientDaBearer } from "@/lib/supabase/bearer";
import { foglioDellaCorsa, registraMomentoFdse, tabellaFdseMancante, targaSuggerita } from "@/lib/fdse-servizio-server";
import { leggiDatiFdse } from "@/lib/fdse-mobile";
import { isUuid } from "@/lib/allegati";

const CAMPI_CORSA = "id, data, ora_partenza, origine, destinazione, cliente_nome, agenzia, n_pax";

/**
 * GET /api/mobile/fdse?corsaId=<uuid> — stato del foglio di servizio della corsa
 * per il dettaglio servizio dell'app autista.
 * Risposta: { disponibile, vettore, foglio, targaSuggerita }
 */
export async function GET(req: Request) {
  const auth = await clientDaBearer(req);
  if (!auth) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });
  const corsaId = new URL(req.url).searchParams.get("corsaId");
  if (!isUuid(corsaId)) return NextResponse.json({ error: "corsaId non valido" }, { status: 400 });

  const { supabase, user } = auth;
  const { data: vettore, error } = await supabase.from("fdse_vettori").select("id").eq("owner_id", user.id).maybeSingle();
  if (error && tabellaFdseMancante(error)) {
    return NextResponse.json({ disponibile: false, vettore: false, foglio: null, targaSuggerita: null });
  }
  const [stato, targa] = await Promise.all([foglioDellaCorsa(supabase, user.id, corsaId), targaSuggerita(supabase, user.id)]);
  return NextResponse.json({ disponibile: stato.disponibile, vettore: !!vettore, foglio: stato.foglio, targaSuggerita: targa });
}

/**
 * POST /api/mobile/fdse — partenza / arrivo dal dettaglio servizio (con km e GPS).
 * Body: { corsaId, azione: "partenza"|"arrivo", posizione: { lat, lng, accuratezza? }, km, targa? }
 * Solo online: l'orario registrato è quello del server.
 */
export async function POST(req: Request) {
  const auth = await clientDaBearer(req);
  if (!auth) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const corsaId = body?.corsaId;
  const azione = body?.azione;
  if (!isUuid(corsaId)) return NextResponse.json({ error: "corsaId non valido" }, { status: 400 });
  if (azione !== "partenza" && azione !== "arrivo") return NextResponse.json({ error: "Azione non valida" }, { status: 400 });

  const dati = leggiDatiFdse(body);
  if (!dati.posizione) return NextResponse.json({ error: "Posizione GPS obbligatoria" }, { status: 400 });
  if (dati.km == null) return NextResponse.json({ error: "Km del contachilometri obbligatori" }, { status: 400 });

  const { data: corsa } = await auth.supabase.from("corse").select(CAMPI_CORSA).eq("id", corsaId).eq("autista_id", auth.user.id).maybeSingle();
  if (!corsa) return NextResponse.json({ error: "Servizio non trovato" }, { status: 404 });

  const esito = await registraMomentoFdse({
    supabase: auth.supabase,
    modalita: "utente",
    autistaId: auth.user.id,
    corsa,
    momento: azione,
    ...dati,
    registratoIl: null,
  });
  const ok = esito.stato === "registrato" || esito.stato === "gia_registrato";
  return NextResponse.json({ ok, fdse: esito }, { status: ok ? 200 : esito.stato === "non_disponibile" ? 503 : 409 });
}
