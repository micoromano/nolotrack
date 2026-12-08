import { NextResponse } from "next/server";
import { clientDaBearer } from "@/lib/supabase/bearer";
import {
  isAzione,
  TIPI_PAGAMENTO,
  testoClienteFine,
  testoClienteInizio,
  valutaTransizione,
} from "@/lib/servizio";
import { inviaTesto, whatsappConfigurato } from "@/lib/whatsapp";
import { momentoPerAzione, type EsitoFdse } from "@/lib/fdse-servizio";
import { registraMomentoFdse } from "@/lib/fdse-servizio-server";
import { leggiDatiFdse } from "@/lib/fdse-mobile";
import type { TipoPagamento } from "@/types";

/**
 * POST /api/mobile/servizio — avanza lo stato del servizio dall'app autista.
 * Body: { corsaId, azione: "inizio"|"fine_corsa"|"pagamento"|"fine_servizio", tipoPagamento?,
 *         posizione?: { lat, lng, accuratezza? }, km?, targa?, ritardoMs? }
 *
 * "Inizio corsa" e "Fine corsa" aggiornano anche il foglio FDSE della corsa
 * (inizio / fine servizio, con GPS e orario del server; con i km crea il foglio
 * e registra la partenza). L'esito FDSE è in `fdse` e non blocca mai il flusso.
 *
 * Stessa macchina a stati del flusso WhatsApp, con gli stessi messaggi di cortesia
 * al cliente (se WhatsApp è configurato e la corsa ha cliente_tel).
 * Idempotente: ripetere un'azione già applicata ritorna 200 senza effetti.
 */
export async function POST(req: Request) {
  const auth = await clientDaBearer(req);
  if (!auth) return NextResponse.json({ error: "Non autenticato" }, { status: 401 });
  const { supabase, user } = auth;

  const body = (await req.json().catch(() => null)) as {
    corsaId?: unknown;
    azione?: unknown;
    tipoPagamento?: unknown;
    posizione?: unknown;
    km?: unknown;
    targa?: unknown;
    ritardoMs?: unknown;
    registratoIl?: unknown;
  } | null;
  const corsaId = typeof body?.corsaId === "string" ? body.corsaId : null;
  if (!corsaId || !/^[0-9a-f-]{36}$/i.test(corsaId)) {
    return NextResponse.json({ error: "corsaId non valido" }, { status: 400 });
  }
  if (!isAzione(body?.azione)) return NextResponse.json({ error: "Azione non valida" }, { status: 400 });
  const azione = body.azione;

  let tipoPagamento: TipoPagamento | undefined;
  if (azione === "pagamento") {
    if (!TIPI_PAGAMENTO.includes(body?.tipoPagamento as TipoPagamento)) {
      return NextResponse.json({ error: "tipoPagamento non valido" }, { status: 400 });
    }
    tipoPagamento = body?.tipoPagamento as TipoPagamento;
  }

  // RLS: l'autista vede solo le proprie corse
  const { data: corsa, error } = await supabase
    .from("corse")
    .select("id, autista_id, data, ora_partenza, origine, destinazione, cliente_nome, cliente_tel, agenzia, n_pax, stato_servizio")
    .eq("id", corsaId)
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!corsa) return NextResponse.json({ error: "Servizio non trovato" }, { status: 404 });

  const esito = valutaTransizione(corsa.stato_servizio, azione);
  // Foglio FDSE: anche sui retry (gia_fatto) — la registrazione è idempotente
  const aggiornaFdse = async (): Promise<EsitoFdse | null> => {
    const momento = momentoPerAzione(azione);
    if (!momento) return null;
    const dati = leggiDatiFdse(body);
    return registraMomentoFdse({
      supabase,
      modalita: "utente",
      autistaId: user.id,
      corsa,
      momento,
      ...dati,
      documentaRitardo: true,
    });
  };

  if (esito.tipo === "gia_fatto") {
    return NextResponse.json({ ok: true, stato: corsa.stato_servizio, giaFatto: true, fdse: await aggiornaFdse() });
  }
  if (esito.tipo === "non_valida") return NextResponse.json({ error: esito.motivo }, { status: 409 });

  // Aggiornamento condizionato allo stato letto: evita doppie transizioni concorrenti (app + WhatsApp)
  const statoLetto = corsa.stato_servizio ?? "da_iniziare";
  let update = supabase
    .from("corse")
    .update({ stato_servizio: esito.nuovoStato, ...(tipoPagamento ? { tipo_pagamento: tipoPagamento } : {}) })
    .eq("id", corsaId);
  update = corsa.stato_servizio ? update.eq("stato_servizio", statoLetto) : update.is("stato_servizio", null);
  const { data: aggiornate, error: errUpdate } = await update.select("id");
  if (errUpdate) return NextResponse.json({ error: errUpdate.message }, { status: 500 });
  if (!aggiornate?.length) {
    return NextResponse.json({ error: "Il servizio è stato modificato nel frattempo, ricarica" }, { status: 409 });
  }

  // Messaggi di cortesia al cliente (best effort, non bloccano la risposta in caso di errore)
  if (corsa.cliente_tel && whatsappConfigurato() && (esito.nuovoStato === "in_corso" || esito.nuovoStato === "completato")) {
    const testo =
      esito.nuovoStato === "in_corso"
        ? testoClienteInizio(corsa.cliente_nome, corsa.origine, corsa.destinazione)
        : testoClienteFine(corsa.cliente_nome);
    try {
      const invio = await inviaTesto(corsa.cliente_tel, testo);
      await supabase.from("whatsapp_log").insert({
        autista_id: user.id,
        corsa_id: corsaId,
        destinatario_tipo: "cliente",
        telefono: corsa.cliente_tel,
        direzione: "out",
        tipo: "testo",
        contenuto: testo,
        wa_message_id: invio.waMessageId,
        stato: invio.ok ? "inviato" : "errore",
        errore_msg: invio.ok ? null : invio.error,
      });
    } catch (e) {
      console.error("Messaggio cliente WhatsApp non inviato:", e);
    }
  }

  return NextResponse.json({ ok: true, stato: esito.nuovoStato, fdse: await aggiornaFdse() });
}
