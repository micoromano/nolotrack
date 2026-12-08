import { describe, it, expect } from "vitest";
import {
  azioneSchema, azioniDisponibili, CAMPI_EXPORT, certificazioneRif, conDatiInChiaro, datetimeLocalRoma,
  documentoExport, durataMinuti, fogliCsv, fogliDaEsibire, foglioPerExport, foglioSchema,
  isoDaDatetimeLocalRoma, isoDaOraRoma, kmPercorsi, linkMappa, malfunzionamentoSchema,
  offsetRomaMinuti, targaSchema, vettoreSchema,
} from "@/lib/fdse";
import { eMalfunzionamento } from "@/lib/fdse-guasti";
import type { FoglioServizio, StatoFdse } from "@/types";
import { generaTokenEsibizione, hashToken, tokenFormatoValido } from "@/lib/fdse-server";

const base = {
  targa: "ab 123 cd",
  conducente_nome: "Marco",
  partenza_prevista_luogo: "Via Roma 1, Roma",
  partenza_prevista_at: "2026-12-02T19:30:00.000Z",
  destinazione: "Aeroporto di Fiumicino",
};

describe("validazione foglio", () => {
  it("normalizza la targa", () => {
    expect(targaSchema.parse("ab 123-cd")).toBe("AB123CD");
    expect(targaSchema.safeParse("??").success).toBe(false);
  });

  it("accetta un foglio minimo e applica i default", () => {
    const r = foglioSchema.parse(base);
    expect(r.targa).toBe("AB123CD");
    expect(r.n_pax).toBe(1);
    expect(r.tipo_servizio).toBe("viaggio");
    expect(r.partenza_tipo).toBe("rimessa");
    expect(r.utente_nominativo).toBeNull();
    expect(r.corsa_id).toBeNull();
  });

  it("accetta solo i tipi di servizio e di partenza previsti", () => {
    expect(foglioSchema.parse({ ...base, tipo_servizio: "tempo", partenza_tipo: "servizio_precedente" }).tipo_servizio).toBe("tempo");
    expect(foglioSchema.safeParse({ ...base, tipo_servizio: "cumulativo" }).success).toBe(false);
    expect(foglioSchema.safeParse({ ...base, partenza_tipo: "strada" }).success).toBe(false);
  });

  it("rifiuta campi obbligatori vuoti e date non ISO", () => {
    expect(foglioSchema.safeParse({ ...base, destinazione: "  " }).success).toBe(false);
    expect(foglioSchema.safeParse({ ...base, partenza_prevista_at: "domani" }).success).toBe(false);
  });

  it("non accetta campi di sistema nel payload", () => {
    const r = foglioSchema.parse({ ...base, stato: "chiuso", codice: "X", partenza_km: 10 } as never);
    expect(r).not.toHaveProperty("stato");
    expect(r).not.toHaveProperty("codice");
    expect(r).not.toHaveProperty("partenza_km");
  });

  it("valida il vettore", () => {
    expect(vettoreSchema.safeParse({ ragione_sociale: "NCC", n_autorizzazione: "1", comune_autorizzazione: "Roma", indirizzo_rimessa: "Via X" }).success).toBe(true);
    expect(vettoreSchema.safeParse({ ragione_sociale: "NCC" }).success).toBe(false);
  });
});

describe("azioni", () => {
  it("schemi dei quattro momenti", () => {
    expect(azioneSchema.safeParse({ azione: "partenza", lat: 41.9, lng: 12.5, km: 1000 }).success).toBe(true);
    expect(azioneSchema.safeParse({ azione: "partenza", lat: 41.9, lng: 12.5 }).success).toBe(false); // km obbligatori
    expect(azioneSchema.safeParse({ azione: "inizio", lat: 41.9, lng: 12.5 }).success).toBe(true);
    expect(azioneSchema.safeParse({ azione: "fine", lat: 41.9, lng: 12.5, rientro: true }).success).toBe(true); // km facoltativi
    expect(azioneSchema.safeParse({ azione: "fine", lat: 41.9, lng: 12.5 }).success).toBe(false); // scelta rientro obbligatoria
    expect(azioneSchema.safeParse({ azione: "arrivo", lat: 41.9, lng: 12.5, km: 1 }).success).toBe(true);
    expect(azioneSchema.safeParse({ azione: "arrivo", lat: 200, lng: 12.5, km: 1 }).success).toBe(false);
    expect(azioneSchema.safeParse({ azione: "annulla" }).success).toBe(true);
    expect(azioneSchema.safeParse({ azione: "avvia", lat: 1, lng: 1, km: 1 }).success).toBe(false);
  });

  it("azioni disponibili per stato", () => {
    expect(azioniDisponibili("bozza")).toEqual(["modifica", "partenza", "annulla"]);
    expect(azioniDisponibili("partito")).toEqual(["inizio"]);
    expect(azioniDisponibili("in_servizio")).toEqual(["fine"]);
    expect(azioniDisponibili("rientro")).toEqual(["arrivo"]);
    expect(azioniDisponibili("chiuso")).toEqual([]);
    expect(azioniDisponibili("annullato")).toEqual([]);
  });

  it("km e durata", () => {
    expect(kmPercorsi({ partenza_km: 12000, fine_km: 12032, arrivo_km: null })).toBe(32);
    expect(kmPercorsi({ partenza_km: 12000, fine_km: 12032, arrivo_km: 12060 })).toBe(60);
    expect(kmPercorsi({ partenza_km: 12000, fine_km: null, arrivo_km: null })).toBeNull();
    expect(durataMinuti({ inizio_at: "2026-12-02T10:00:00Z", fine_at: "2026-12-02T10:45:30Z" })).toBe(46);
    expect(durataMinuti({ inizio_at: "2026-12-02T10:00:00Z", fine_at: null })).toBeNull();
    expect(linkMappa(41.9, 12.5)).toContain("41.900000,12.500000");
    expect(linkMappa(null, 12.5)).toBeNull();
  });
});

describe("fuso orario di Roma", () => {
  it("offset solare e legale", () => {
    expect(offsetRomaMinuti(new Date("2026-01-15T12:00:00Z"))).toBe(60);
    expect(offsetRomaMinuti(new Date("2026-07-15T12:00:00Z"))).toBe(120);
  });

  it("converte data e ora italiane in UTC", () => {
    expect(isoDaOraRoma("2026-12-02", "20:30")).toBe("2026-12-02T19:30:00.000Z");
    expect(isoDaOraRoma("2026-07-01", "08:00")).toBe("2026-07-01T06:00:00.000Z");
    // giorno del passaggio all'ora legale (29/03/2026)
    expect(isoDaOraRoma("2026-03-29", "12:00")).toBe("2026-03-29T10:00:00.000Z");
  });

  it("andata e ritorno con datetime-local", () => {
    const iso = "2026-12-02T19:30:00.000Z";
    expect(datetimeLocalRoma(iso)).toBe("2026-12-02T20:30");
    expect(isoDaDatetimeLocalRoma(datetimeLocalRoma(iso))).toBe(iso);
  });
});

describe("fogli da esibire al controllo", () => {
  const adesso = new Date("2026-12-02T18:00:00Z");
  type P = "rimessa" | "area" | "servizio_precedente";
  const f = (id: string, stato: StatoFdse, partenza: string | null, tipo: P = "servizio_precedente", created = partenza ?? "2026-12-02T17:00:00Z") =>
    ({ id, stato, partenza_at: partenza, created_at: created, partenza_tipo: tipo });

  it("mostra i servizi dall'ultima partenza dalla rimessa", () => {
    const fogli = [
      f("ieri", "chiuso", "2026-12-01T09:00:00Z", "rimessa"),
      f("rimessa", "chiuso", "2026-12-02T08:00:00Z", "rimessa"),
      f("dopo", "chiuso", "2026-12-02T10:00:00Z"),
      f("prima", "chiuso", "2026-12-02T07:00:00Z"),
    ];
    expect(fogliDaEsibire(fogli, adesso).map(x => x.id)).toEqual(["dopo", "rimessa"]);
  });

  it("le aree di stazionamento autorizzate valgono come la rimessa", () => {
    const fogli = [
      f("rimessa", "chiuso", "2026-12-02T08:00:00Z", "rimessa"),
      f("area", "chiuso", "2026-12-02T11:00:00Z", "area"),
      f("dopo", "chiuso", "2026-12-02T12:00:00Z"),
    ];
    expect(fogliDaEsibire(fogli, adesso).map(x => x.id)).toEqual(["dopo", "area"]);
  });

  it("include sempre i fogli aperti e le bozze", () => {
    const fogli = [
      f("rimessa", "chiuso", "2026-12-02T08:00:00Z", "rimessa"),
      f("bozza-vecchia", "bozza", null, "rimessa", "2026-12-01T20:00:00Z"),
      f("rientro-vecchio", "rientro", "2026-12-01T21:00:00Z"),
      f("in-servizio", "in_servizio", "2026-12-02T12:00:00Z"),
    ];
    const ids = fogliDaEsibire(fogli, adesso).map(x => x.id);
    expect(ids).toEqual(expect.arrayContaining(["bozza-vecchia", "rientro-vecchio", "in-servizio"]));
  });

  it("senza partenze dalla rimessa usa le ultime 24 ore", () => {
    const fogli = [
      f("recente", "chiuso", "2026-12-02T09:00:00Z"),
      f("vecchio", "chiuso", "2026-11-30T09:00:00Z"),
    ];
    expect(fogliDaEsibire(fogli, adesso).map(x => x.id)).toEqual(["recente"]);
  });
});

describe("dati in chiaro per titolare e organi di controllo", () => {
  it("ricompone targa, conducente e utente dagli pseudonimi", () => {
    const f = { id: "a", targa: "T-1", conducente_nome: "C-1", utente_nominativo: "U-1" };
    const r = conDatiInChiaro(f, [{ foglio_id: "a", targa: "AB123CD", conducente_nome: "Marco", utente_nominativo: "Mario Rossi" }]);
    expect(r).toEqual({ id: "a", targa: "AB123CD", conducente_nome: "Marco", utente_nominativo: "Mario Rossi" });
  });

  it("lascia gli pseudonimi se i dati riservati sono stati cancellati", () => {
    const f = { id: "a", targa: "T-1", conducente_nome: "C-1", utente_nominativo: "U-1" };
    expect(conDatiInChiaro(f, [{ foglio_id: "a", targa: null, conducente_nome: null, utente_nominativo: null }])).toEqual(f);
    expect(conDatiInChiaro(f, [])).toBe(f);
  });
});

describe("esportazione in formati aperti", () => {
  const foglio = {
    id: "x", codice: "FDSE-2026-ABC", stato: "chiuso", tipo_servizio: "viaggio", targa: "AB123CD",
    conducente_nome: "Marco", utente_nominativo: 'Rossi; "Mario"', committente: null, n_pax: 2,
    partenza_tipo: "rimessa", partenza_prevista_luogo: "Via Roma 1", partenza_prevista_at: "2026-12-02T10:00:00Z",
    destinazione: "FCO", vettore_snapshot: { ragione_sociale: "NCC Srl", n_autorizzazione: "12", comune_autorizzazione: "Roma" },
    partenza_km: 100, hash_chiusura: "f".repeat(64), certificazione_rif: "ISO/IEC 27001: A · ISO/IEC 25010: B",
  } as unknown as FoglioServizio;

  it("JSON con tutti i campi, vettore e registro", () => {
    const e = foglioPerExport(foglio, [{ id: 1, tipo: "creazione", dati: {}, autore_id: null, created_at: "t", hash_prec: null, hash: "h" }]);
    for (const k of CAMPI_EXPORT) expect(e).toHaveProperty(k);
    expect(e.vettore).toEqual(foglio.vettore_snapshot);
    expect(e.registro_eventi[0].hash).toBe("h");
    const doc = documentoExport([e]);
    expect(doc.formato).toBe("fdse-export/1");
    expect(JSON.parse(JSON.stringify(doc)).fogli).toHaveLength(1);
  });

  it("CSV con intestazione e celle protette", () => {
    const csv = fogliCsv([foglio]);
    const [testa, riga] = csv.trim().split("\r\n");
    expect(testa.split(";")[0]).toBe("codice");
    expect(riga).toContain('"Rossi; ""Mario"""');
    expect(riga).toContain("NCC Srl");
  });
});

describe("certificazioni dell'applicativo", () => {
  it("richiede entrambe le certificazioni", () => {
    expect(certificazioneRif({})).toBeNull();
    expect(certificazioneRif({ FDSE_CERT_ISO27001: "IT-123 Ente X scad. 2029" })).toBeNull();
    expect(certificazioneRif({ FDSE_CERT_ISO27001: "IT-123", FDSE_CERT_ISO25010: "Q-9" }))
      .toBe("ISO/IEC 27001: IT-123 · ISO/IEC 25010: Q-9");
  });
});

describe("malfunzionamenti", () => {
  it("distingue i guasti dagli errori applicativi", () => {
    expect(eMalfunzionamento(new TypeError("Failed to fetch"))).toBe(true);
    expect(eMalfunzionamento(null, 503)).toBe(true);
    expect(eMalfunzionamento(null, 409)).toBe(false);
    expect(eMalfunzionamento(new Error("altro"))).toBe(false);
  });

  it("valida l'intervallo del guasto", () => {
    expect(malfunzionamentoSchema.safeParse({ inizio_at: "2026-12-02T10:00:00Z", fine_at: "2026-12-02T10:20:00Z" }).success).toBe(true);
    expect(malfunzionamentoSchema.safeParse({ inizio_at: "2026-12-02T10:20:00Z", fine_at: "2026-12-02T10:00:00Z" }).success).toBe(false);
  });
});

describe("token di esibizione", () => {
  it("genera token robusti e ne salva solo l'hash", () => {
    const t = generaTokenEsibizione();
    expect(tokenFormatoValido(t)).toBe(true);
    expect(t).not.toBe(generaTokenEsibizione());
    expect(hashToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(t)).not.toContain(t);
    expect(tokenFormatoValido("../../etc")).toBe(false);
  });
});
