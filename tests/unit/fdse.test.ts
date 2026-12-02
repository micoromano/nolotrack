import { describe, it, expect } from "vitest";
import {
  azioneSchema, azioniDisponibili, datetimeLocalRoma, durataMinuti, fogliDaEsibire,
  foglioSchema, isoDaDatetimeLocalRoma, isoDaOraRoma, kmPercorsi, linkMappa,
  offsetRomaMinuti, targaSchema, vettoreSchema,
} from "@/lib/fdse";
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
    expect(r.partenza_da_rimessa).toBe(false);
    expect(r.utente_nominativo).toBeNull();
    expect(r.corsa_id).toBeNull();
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
  it("schema avvio richiede posizione e km", () => {
    expect(azioneSchema.safeParse({ azione: "avvia", lat: 41.9, lng: 12.5, km: 1000 }).success).toBe(true);
    expect(azioneSchema.safeParse({ azione: "avvia", lat: 41.9, km: 1000 }).success).toBe(false);
    expect(azioneSchema.safeParse({ azione: "chiudi", lat: 200, lng: 12.5, km: 1 }).success).toBe(false);
    expect(azioneSchema.safeParse({ azione: "annulla" }).success).toBe(true);
    expect(azioneSchema.safeParse({ azione: "cancella" }).success).toBe(false);
  });

  it("azioni disponibili per stato", () => {
    expect(azioniDisponibili("bozza")).toEqual(["modifica", "avvia", "annulla"]);
    expect(azioniDisponibili("in_corso")).toEqual(["chiudi"]);
    expect(azioniDisponibili("chiuso")).toEqual([]);
    expect(azioniDisponibili("annullato")).toEqual([]);
  });

  it("km e durata", () => {
    expect(kmPercorsi({ partenza_km: 12000, arrivo_km: 12032 })).toBe(32);
    expect(kmPercorsi({ partenza_km: 12000, arrivo_km: null })).toBeNull();
    expect(durataMinuti({ partenza_at: "2026-12-02T10:00:00Z", arrivo_at: "2026-12-02T10:45:30Z" })).toBe(46);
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
  const f = (id: string, stato: "bozza" | "in_corso" | "chiuso" | "annullato", partenza: string | null, rimessa = false, created = partenza ?? "2026-12-02T17:00:00Z") =>
    ({ id, stato, partenza_at: partenza, created_at: created, partenza_da_rimessa: rimessa });

  it("mostra i servizi dall'ultima partenza dalla rimessa", () => {
    const fogli = [
      f("ieri", "chiuso", "2026-12-01T09:00:00Z", true),
      f("rimessa", "chiuso", "2026-12-02T08:00:00Z", true),
      f("dopo", "chiuso", "2026-12-02T10:00:00Z"),
      f("prima", "chiuso", "2026-12-02T07:00:00Z", false),
    ];
    expect(fogliDaEsibire(fogli, adesso).map(x => x.id)).toEqual(["dopo", "rimessa"]);
  });

  it("include sempre i fogli aperti", () => {
    const fogli = [
      f("rimessa", "chiuso", "2026-12-02T08:00:00Z", true),
      f("bozza-vecchia", "bozza", null, false, "2026-12-01T20:00:00Z"),
      f("in-corso", "in_corso", "2026-12-02T12:00:00Z"),
    ];
    const ids = fogliDaEsibire(fogli, adesso).map(x => x.id);
    expect(ids).toContain("bozza-vecchia");
    expect(ids).toContain("in-corso");
  });

  it("senza partenze dalla rimessa usa le ultime 24 ore", () => {
    const fogli = [
      f("recente", "chiuso", "2026-12-02T09:00:00Z"),
      f("vecchio", "chiuso", "2026-11-30T09:00:00Z"),
    ];
    expect(fogliDaEsibire(fogli, adesso).map(x => x.id)).toEqual(["recente"]);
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
