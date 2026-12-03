import type { FoglioServizio } from "@/types";
import {
  chiusuraLabel, durataMinuti, formatCoordinate, formatDataOra, kmPercorsi, linkMappa,
  partenzaTipoLabel, tipoServizioLabel,
} from "@/lib/fdse";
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

function Momento({
  titolo, at, lat, lng, accuratezza, km,
}: {
  titolo: string; at: string | null; lat: number | null; lng: number | null; accuratezza: number | null; km?: number | null;
}) {
  return (
    <div className="py-1">
      <p className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant mt-2">{titolo}</p>
      <Riga label="Data e ora" mono>{formatDataOra(at)}</Riga>
      <Riga label="Luogo"><Posizione lat={lat} lng={lng} accuratezza={accuratezza} /></Riga>
      {km !== undefined && <Riga label="Km" mono>{km ?? "—"}</Riga>}
    </div>
  );
}

/**
 * Scheda completa di un foglio di servizio. Usata nel dettaglio interno,
 * nella vista di controllo sul dispositivo e nella pagina pubblica di
 * verifica. Mostra i dati come li riceve: in chiaro se il chiamante li ha
 * già ricomposti (titolare, organi di controllo), altrimenti pseudonimizzati.
 */
export default function SchedaFoglio({ f }: { f: FoglioServizio }) {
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
        <Riga label="Tipo servizio">{tipoServizioLabel[f.tipo_servizio] ?? f.tipo_servizio}</Riga>
        <Riga label="Certificazioni applicativo">
          {f.certificazione_rif ?? <span className="text-error">non indicate — foglio non idoneo (art. 5 c.3)</span>}
        </Riga>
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
        <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-2">Servizio prenotato</h3>
        <Riga label="Partenza">{partenzaTipoLabel[f.partenza_tipo] ?? f.partenza_tipo}</Riga>
        <Riga label="Luogo di partenza previsto">{f.partenza_prevista_luogo}</Riga>
        <Riga label="Orario previsto" mono>{formatDataOra(f.partenza_prevista_at)}</Riga>
        <Riga label="Destinazione">{f.destinazione}</Riga>
        <Riga label="Utente">{f.utente_nominativo ?? "—"}</Riga>
        {f.committente && <Riga label="Committente">{f.committente}</Riga>}
        <Riga label="Passeggeri" mono>{f.n_pax}</Riga>
        {f.note && <Riga label="Note">{f.note}</Riga>}
        {f.pseudonimizzato_at && (
          <p className="text-[11px] text-on-surface-variant mt-2">Dati personali pseudonimizzati il {formatDataOra(f.pseudonimizzato_at)}.</p>
        )}
      </section>

      <section className="glass-card rounded-2xl p-5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant mb-1">Rilevazioni automatiche</h3>
        <Momento titolo="Partenza" at={f.partenza_at} lat={f.partenza_lat} lng={f.partenza_lng} accuratezza={f.partenza_accuratezza_m} km={f.partenza_km} />
        <Momento titolo="Inizio servizio (prelievo)" at={f.inizio_at} lat={f.inizio_lat} lng={f.inizio_lng} accuratezza={f.inizio_accuratezza_m} />
        <Momento
          titolo={f.tipo_servizio === "tempo" ? "Fine servizio (ultimo spostamento)" : "Fine servizio"}
          at={f.fine_at} lat={f.fine_lat} lng={f.fine_lng} accuratezza={f.fine_accuratezza_m} km={f.fine_km}
        />
        {(f.arrivo_at || f.stato === "rientro") && (
          <Momento titolo="Arrivo (rimessa)" at={f.arrivo_at} lat={f.arrivo_lat} lng={f.arrivo_lng} accuratezza={f.arrivo_accuratezza_m} km={f.arrivo_km} />
        )}
        <div className="mt-2">
          {km != null && <Riga label="Km percorsi" mono>{km}</Riga>}
          {durata != null && <Riga label="Durata servizio" mono>{Math.floor(durata / 60)}h {String(durata % 60).padStart(2, "0")}m</Riga>}
          {f.km_fonte && <Riga label="Fonte km">{f.km_fonte === "telematica" ? "Strumentazione di bordo" : "Lettura del conducente"}</Riga>}
          {f.chiuso_at && (
            <Riga label="Registrato" mono>
              {formatDataOra(f.chiuso_at)}{f.chiusura_motivo && <span className="font-sans text-on-surface-variant"> · {chiusuraLabel[f.chiusura_motivo] ?? f.chiusura_motivo}</span>}
            </Riga>
          )}
          {f.stato === "annullato" && (
            <>
              <Riga label="Annullato il" mono>{formatDataOra(f.annullato_at)}</Riga>
              {f.annullamento_motivo && <Riga label="Motivo">{f.annullamento_motivo}</Riga>}
            </>
          )}
          {f.hash_chiusura && <Riga label="Sigillo" mono><span className="text-[11px] break-all">{f.hash_chiusura}</span></Riga>}
        </div>
      </section>
    </div>
  );
}
