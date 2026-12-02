import type { Metadata } from "next";
import { adminClient, hashToken, tokenFormatoValido } from "@/lib/fdse-server";
import { fogliDaEsibire, formatDataOra, isoGiorniFa, scaduto } from "@/lib/fdse";
import SchedaFoglio from "@/components/fdse/scheda-foglio";
import type { FoglioServizio } from "@/types";

/**
 * Pagina pubblica di sola lettura per gli organi di controllo (QR code).
 * Accesso solo con token valido e non scaduto; ogni consultazione viene
 * registrata nel registro eventi dei fogli mostrati.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Verifica fogli di servizio NCC",
  robots: { index: false, follow: false },
};

function Messaggio({ titolo, testo }: { titolo: string; testo: string }) {
  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-background">
      <div className="glass-card rounded-2xl p-8 max-w-md text-center space-y-2">
        <h1 className="font-heading text-xl font-bold text-primary">{titolo}</h1>
        <p className="text-sm text-on-surface-variant">{testo}</p>
      </div>
    </main>
  );
}

export default async function VerificaPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!tokenFormatoValido(token)) {
    return <Messaggio titolo="Codice non valido" testo="Il QR code non è riconosciuto." />;
  }

  const admin = adminClient();
  if (!admin) {
    return <Messaggio titolo="Servizio non disponibile" testo="Verifica temporaneamente non disponibile. Richiedere il foglio sul dispositivo del conducente." />;
  }

  const { data: esibizione } = await admin
    .from("fdse_esibizioni")
    .select("id, autista_id, scade_at, accessi")
    .eq("token_hash", hashToken(token))
    .maybeSingle();

  if (!esibizione) {
    return <Messaggio titolo="Codice non valido" testo="Il QR code non è riconosciuto." />;
  }
  if (scaduto(esibizione.scade_at)) {
    return <Messaggio titolo="Codice scaduto" testo="Chiedere al conducente di generare un nuovo QR code." />;
  }

  const setteGiorniFa = isoGiorniFa(7);
  const { data } = await admin
    .from("fdse_fogli")
    .select("*")
    .eq("autista_id", esibizione.autista_id)
    .gte("created_at", setteGiorniFa)
    .order("created_at", { ascending: false })
    .limit(200);

  const fogli = fogliDaEsibire((data ?? []) as FoglioServizio[]);

  // Tracciamento dell'esibizione (log minimizzato: canale e id esibizione)
  await admin
    .from("fdse_esibizioni")
    .update({ accessi: (esibizione.accessi ?? 0) + 1, ultimo_accesso_at: new Date().toISOString() })
    .eq("id", esibizione.id);
  if (fogli.length) {
    await admin.from("fdse_eventi").insert(
      fogli.map(f => ({ foglio_id: f.id, tipo: "esibizione", dati: { canale: "qr", esibizione_id: esibizione.id } })),
    );
  }

  return (
    <main className="min-h-screen bg-background px-4 py-8">
      <div className="max-w-2xl mx-auto space-y-6">
        <header className="space-y-1">
          <p className="text-[11px] uppercase tracking-widest text-on-surface-variant">Foglio di servizio elettronico NCC</p>
          <h1 className="font-heading text-2xl font-bold text-primary">Verifica organi di controllo</h1>
          <p className="text-xs text-on-surface-variant">
            Fogli dei servizi svolti dall&apos;ultima partenza dalla rimessa · consultato il {formatDataOra(new Date().toISOString())} ·
            link valido fino alle {formatDataOra(esibizione.scade_at)}
          </p>
        </header>

        {!fogli.length && (
          <div className="glass-card rounded-2xl p-6 text-sm text-on-surface-variant">Nessun foglio di servizio nel periodo.</div>
        )}

        {fogli.map(f => (
          <article key={f.id} className="space-y-2">
            <SchedaFoglio f={f} />
          </article>
        ))}

        <footer className="text-[11px] text-on-surface-variant text-center pb-8">
          Documento generato da NoloTrack. Dati personali dell&apos;utente pseudonimizzati a fine servizio.
        </footer>
      </div>
    </main>
  );
}
