import { createClient } from "@/lib/supabase/server";
import { scadenzaRichiesta } from "@/lib/cancellazione";
import { Trash } from "@phosphor-icons/react/dist/ssr";
import EseguiCancellazione from "./esegui";

interface RigaRichiesta {
  id: string;
  autista_id: string;
  email: string | null;
  motivo: string | null;
  stato: "richiesta" | "completata" | "annullata";
  esito: "eliminato" | "anonimizzato" | null;
  richiesta_at: string;
  chiusa_at: string | null;
}

const giorno = (iso: string) => new Date(iso).toLocaleDateString("it-IT");

export default async function AdminCancellazioniPage() {
  const supabase = await createClient();
  const [res] = await Promise.allSettled([
    supabase
      .from("richieste_cancellazione")
      .select("id, autista_id, email, motivo, stato, esito, richiesta_at, chiusa_at")
      .order("richiesta_at", { ascending: false })
      .limit(100),
  ]);
  const righe = (res.status === "fulfilled" ? res.value.data ?? [] : []) as RigaRichiesta[];
  const tabellaMancante = res.status === "fulfilled" && !!res.value.error;
  const aperte = righe.filter(r => r.stato === "richiesta");

  return (
    <div>
      <header className="sticky top-0 z-30 bg-surface/80 backdrop-blur-xl border-b border-border-subtle h-16 flex items-center px-4 md:px-10">
        <div>
          <h1 className="font-heading text-lg font-bold text-primary">Cancellazioni account</h1>
          <p className="text-xs text-on-surface-variant">{aperte.length} richieste da eseguire entro 30 giorni</p>
        </div>
      </header>
      <div className="px-4 md:px-10 py-8 space-y-4 max-w-3xl">
        {tabellaMancante && (
          <p className="text-sm text-amber-400">
            Tabella <code>richieste_cancellazione</code> assente: eseguire <code>supabase/migrations/20261209_cancellazione_account.sql</code>.
          </p>
        )}
        {!tabellaMancante && righe.length === 0 && (
          <div className="glass-card rounded-2xl px-6 py-12 text-center">
            <Trash size={28} weight="light" className="text-on-surface-variant mx-auto mb-2" />
            <p className="text-sm text-on-surface-variant">Nessuna richiesta di cancellazione.</p>
          </div>
        )}
        {righe.map(r => (
          <div key={r.id} className="glass-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-medium text-foreground truncate">{r.email ?? r.autista_id}</p>
              <p className="text-xs text-on-surface-variant">
                Richiesta il {giorno(r.richiesta_at)}
                {r.stato === "richiesta" && <> · scade il {giorno(scadenzaRichiesta(r.richiesta_at).toISOString())}</>}
                {r.chiusa_at && <> · chiusa il {giorno(r.chiusa_at)}</>}
              </p>
              {r.motivo && <p className="text-xs text-on-surface-variant italic">“{r.motivo}”</p>}
            </div>
            {r.stato === "richiesta" ? (
              <EseguiCancellazione id={r.id} />
            ) : (
              <span className="text-xs bg-muted px-2 py-0.5 rounded w-fit">
                {r.stato === "annullata" ? "Annullata dall'utente" : r.esito === "anonimizzato" ? "Anonimizzato" : "Eliminato"}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
