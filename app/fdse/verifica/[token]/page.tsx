import type { Metadata } from "next";
import { adminClient, caricaFogliCompleti, fogliDaEsibirePer, hashToken, tokenFormatoValido } from "@/lib/fdse-server";
import { formatDataOra, scaduto } from "@/lib/fdse";
import { SealCheck } from "@phosphor-icons/react/dist/ssr";
import SchedaFoglio from "@/components/fdse/scheda-foglio";

/**
 * Pagina pubblica di sola lettura per gli organi di controllo (QR code,
 * art. 6 c.1 lett. b). Accesso solo con token valido e non scaduto. I dati
 * pseudonimizzati sono mostrati in chiaro (art. 3 c.2: accesso degli organi
 * di vigilanza e controllo). Ogni consultazione viene registrata nel log
 * accessi e nel registro eventi dei fogli mostrati.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Verifica fogli di servizio NCC",
  robots: { index: false, follow: false },
};

function Messaggio({ titolo, testo }: { titolo: string; testo: string }) {
  return (
    <main className="public-shell flex min-h-dvh items-center justify-center bg-background p-6">
      <div className="glass-card rounded-2xl p-8 max-w-md text-center space-y-2">
        <h1 className="text-xl font-bold tracking-tight">{titolo}</h1>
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

  const fogli = await caricaFogliCompleti(admin, await fogliDaEsibirePer(admin, esibizione.autista_id));

  // Tracciamento dell'esibizione (log minimizzato: canale e id esibizione)
  await admin
    .from("fdse_esibizioni")
    .update({ accessi: (esibizione.accessi ?? 0) + 1, ultimo_accesso_at: new Date().toISOString() })
    .eq("id", esibizione.id);
  await admin.from("fdse_accessi").insert({
    autista_id: esibizione.autista_id, canale: "verifica_qr", esibizione_id: esibizione.id,
  });
  if (fogli.length) {
    await admin.from("fdse_eventi").insert(
      fogli.map(({ foglio }) => ({ foglio_id: foglio.id, tipo: "esibizione", dati: { canale: "qr", esibizione_id: esibizione.id } })),
    );
  }

  return (
    <main className="public-shell min-h-dvh bg-background px-4 py-8">
      <div className="max-w-2xl mx-auto space-y-6">
        <header className="glass-card space-y-3 rounded-xl p-5 sm:p-7">
          <p className="inline-flex items-center gap-2 rounded-full bg-success-emerald/15 px-3 py-1 text-xs font-semibold text-success-emerald">
            <SealCheck aria-hidden size={16} />
            Codice di esibizione valido
          </p>
          <h1 className="text-2xl font-bold tracking-tight">Verifica organi di controllo</h1>
          <p className="text-sm leading-relaxed text-on-surface-variant">
            Fogli dei servizi svolti dall&apos;ultima partenza dalla rimessa · consultato il {formatDataOra(new Date().toISOString())} ·
            link valido fino alle {formatDataOra(esibizione.scade_at)}
          </p>
        </header>

        {!fogli.length && (
          <div className="glass-card rounded-2xl p-6 text-sm text-on-surface-variant">Nessun foglio di servizio nel periodo.</div>
        )}

        {fogli.length > 0 && (
          <a
            href={`/fdse/verifica/${token}/copia`}
            className="block text-center glass-card rounded-2xl p-4 text-sm font-semibold text-primary hover:underline"
          >
            Scarica copia digitale (JSON, formato aperto)
          </a>
        )}

        {fogli.map(({ foglio }) => (
          <article key={foglio.id} className="space-y-2">
            <SchedaFoglio f={foglio} />
          </article>
        ))}

        <footer className="text-[11px] text-on-surface-variant text-center pb-8">
          Documento generato da NoloTrack. Dati mostrati in chiaro agli organi di controllo (art. 3 c.2 del decreto 20/11/2026); la consultazione è registrata.
        </footer>
      </div>
    </main>
  );
}
