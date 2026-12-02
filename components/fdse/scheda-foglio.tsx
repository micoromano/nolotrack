import type { FoglioServizio } from "@/types";
import { durataMinuti, formatCoordinate, formatDataOra, kmPercorsi, linkMappa } from "@/lib/fdse";
import { Riga, StatoBadge } from "@/components/fdse/ui";

function Posizione({ lat, lng, accuratezza }: { lat: number | null; lng: number | null; accuratezza: number | null }) {
  const href = linkMappa(lat, lng);
  if (!href) return <>—</>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline font-mono">
      {formatCoordinate(lat, lng)}
      {accuratezza != null && <span className="text-on-surface-variant"> ±{Math.round(accuratezza)} m</span>}
    </a>
  );
}

/**
 * Scheda completa di un foglio di servizio. Usata sia nel dettaglio interno
 * sia nella pagina pubblica di verifica per gli organi di controllo.
 */
export default function SchedaFoglio({
  f,
  utenteRiservato,
}: {
  f: FoglioServizio;
  /** Nominativo in chiaro dopo la pseudonimizzazione: solo per il titolare. */
  utenteRiservato?: string | null;
}) {
  const v = f.vettore_snapshot ?? {};
  const km = kmPercorsi(f);
  const durata = durataMinuti(f);

  return (
    <div className="space-y-4">
      <section className="glass-card rounded-2xl p-5">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-on-surface-variant">Codice identificativo</p>
            <p className="font-mono text-base font-bold text-foreground break-all">{f.codice}</p>
          </div>
          <StatoBadge stato={f.stato} />
        </div>
        <Riga label="Generato il" mono>{formatDataOra(f.data_prenotazione)}</Riga>
        {f.certificazione_rif && <Riga label="Applicativo certificato">{f.certificazione_rif}</Riga>}
      </section>

      <section className="glass-card rounded-2xl p-5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-2">Vettore e veicolo</h3>
        <Riga label="Vettore">{v.ragione_sociale ?? "—"}</Riga>
        {v.partita_iva && <Riga label="P. IVA" mono>{v.partita_iva}</Riga>}
        <Riga label="Autorizzazione NCC">{v.n_autorizzazione ?? "—"} · {v.comune_autorizzazione ?? "—"}</Riga>
        {v.n_iscrizione_rent && <Riga label="Iscrizione RENT" mono>{v.n_iscrizione_rent}</Riga>}
        <Riga label="Rimessa">{v.indirizzo_rimessa ?? "—"}</Riga>
        <Riga label="Targa" mono>{f.targa}</Riga>
        <Riga label="Conducente">{f.conducente_nome}</Riga>
      </section>

      <section className="glass-card rounded-2xl p-5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-2">Servizio</h3>
        <Riga label="Partenza prevista">{f.partenza_prevista_luogo}</Riga>
        <Riga label="Orario previsto" mono>{formatDataOra(f.partenza_prevista_at)}</Riga>
        <Riga label="Dalla rimessa">{f.partenza_da_rimessa ? "Sì" : "No"}</Riga>
        <Riga label="Destinazione">{f.destinazione}</Riga>
        <Riga label="Utente">
          {f.utente_nominativo ?? (f.utente_pseudonimo ? <span className="font-mono">{f.utente_pseudonimo}</span> : "—")}
          {utenteRiservato && <span className="block text-[11px] text-on-surface-variant">riservato: {utenteRiservato}</span>}
        </Riga>
        {f.committente && <Riga label="Committente">{f.committente}</Riga>}
        <Riga label="Passeggeri" mono>{f.n_pax}</Riga>
        {f.note && <Riga label="Note">{f.note}</Riga>}
      </section>

      <section className="glass-card rounded-2xl p-5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-2">Rilevazioni</h3>
        <Riga label="Inizio servizio" mono>{formatDataOra(f.partenza_at)}</Riga>
        <Riga label="Posizione partenza"><Posizione lat={f.partenza_lat} lng={f.partenza_lng} accuratezza={f.partenza_accuratezza_m} /></Riga>
        <Riga label="Km partenza" mono>{f.partenza_km ?? "—"}</Riga>
        <Riga label="Fine servizio" mono>{formatDataOra(f.arrivo_at)}</Riga>
        <Riga label="Posizione arrivo"><Posizione lat={f.arrivo_lat} lng={f.arrivo_lng} accuratezza={f.arrivo_accuratezza_m} /></Riga>
        <Riga label="Km arrivo" mono>{f.arrivo_km ?? "—"}</Riga>
        {km != null && <Riga label="Km percorsi" mono>{km}</Riga>}
        {durata != null && <Riga label="Durata" mono>{Math.floor(durata / 60)}h {String(durata % 60).padStart(2, "0")}m</Riga>}
        {f.km_fonte && <Riga label="Fonte km">{f.km_fonte === "telematica" ? "Strumentazione di bordo" : "Lettura del conducente"}</Riga>}
        {f.stato === "annullato" && (
          <>
            <Riga label="Annullato il" mono>{formatDataOra(f.annullato_at)}</Riga>
            {f.annullamento_motivo && <Riga label="Motivo">{f.annullamento_motivo}</Riga>}
          </>
        )}
        {f.hash_chiusura && <Riga label="Sigillo" mono><span className="text-[11px] break-all">{f.hash_chiusura}</span></Riga>}
      </section>
    </div>
  );
}
