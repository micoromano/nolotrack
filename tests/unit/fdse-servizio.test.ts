import { describe, it, expect } from "vitest";
import { datiFoglioDaCorsa, inRitardo, messaggioEsito, momentoPerAzione, pianoFdse, RITARDO_MAX_MS } from "@/lib/fdse-servizio";
import { leggiDatiFdse } from "@/lib/fdse-mobile";

describe("azioni del servizio → momenti FDSE", () => {
  it("solo inizio e fine corsa toccano il foglio", () => {
    expect(momentoPerAzione("inizio")).toBe("inizio");
    expect(momentoPerAzione("fine_corsa")).toBe("fine");
    expect(momentoPerAzione("pagamento")).toBeNull();
    expect(momentoPerAzione("fine_servizio")).toBeNull();
  });
});

describe("piano FDSE", () => {
  it("inizio senza foglio: con i km crea, parte e inizia", () => {
    expect(pianoFdse(null, "inizio", { km: 12000 })).toEqual({ tipo: "esegui", passi: ["crea", "partenza", "inizio"] });
  });
  it("inizio senza foglio e senza km: prepara solo la bozza", () => {
    expect(pianoFdse(null, "inizio")).toEqual({ tipo: "serve_partenza", passi: ["crea"] });
    expect(pianoFdse("bozza", "inizio")).toEqual({ tipo: "serve_partenza", passi: [] });
  });
  it("un foglio annullato non conta", () => {
    expect(pianoFdse("annullato", "inizio", { km: 1 })).toEqual({ tipo: "esegui", passi: ["crea", "partenza", "inizio"] });
  });
  it("inizio da foglio partito", () => {
    expect(pianoFdse("partito", "inizio")).toEqual({ tipo: "esegui", passi: ["inizio"] });
    expect(pianoFdse("bozza", "inizio", { km: 5 })).toEqual({ tipo: "esegui", passi: ["partenza", "inizio"] });
  });
  it("idempotente: momenti già registrati non si ripetono", () => {
    for (const s of ["in_servizio", "rientro", "chiuso"] as const) expect(pianoFdse(s, "inizio").tipo).toBe("gia_registrato");
    for (const s of ["rientro", "chiuso"] as const) expect(pianoFdse(s, "fine").tipo).toBe("gia_registrato");
    expect(pianoFdse("partito", "partenza", { km: 1 }).tipo).toBe("gia_registrato");
    expect(pianoFdse("chiuso", "arrivo", { km: 1 }).tipo).toBe("gia_registrato");
  });
  it("fine servizio solo dopo l'inizio", () => {
    expect(pianoFdse("in_servizio", "fine")).toEqual({ tipo: "esegui", passi: ["fine"] });
    expect(pianoFdse("partito", "fine").tipo).toBe("non_applicabile");
    expect(pianoFdse(null, "fine").tipo).toBe("non_applicabile");
  });
  it("partenza e arrivo richiedono i km", () => {
    expect(pianoFdse(null, "partenza").tipo).toBe("non_applicabile");
    expect(pianoFdse(null, "partenza", { km: 100 })).toEqual({ tipo: "esegui", passi: ["crea", "partenza"] });
    expect(pianoFdse("rientro", "arrivo").tipo).toBe("non_applicabile");
    expect(pianoFdse("rientro", "arrivo", { km: 150 })).toEqual({ tipo: "esegui", passi: ["arrivo"] });
    expect(pianoFdse("in_servizio", "arrivo", { km: 150 }).tipo).toBe("non_applicabile");
  });
  it("km non validi = km assenti", () => {
    expect(pianoFdse(null, "inizio", { km: -1 }).tipo).toBe("serve_partenza");
    expect(pianoFdse(null, "inizio", { km: Number.NaN }).tipo).toBe("serve_partenza");
  });
});

describe("ritardo", () => {
  const ora = 1_800_000_000_000;
  it("entro la soglia l'orario del server è attendibile", () => {
    expect(inRitardo(ora - 10_000, ora)).toBe(false);
    expect(inRitardo(null, ora)).toBe(false);
  });
  it("oltre la soglia no", () => {
    expect(inRitardo(ora - RITARDO_MAX_MS - 1, ora)).toBe(true);
  });
});

describe("foglio dalla corsa", () => {
  const corsa = {
    id: "55555555-5555-4555-8555-555555555555", data: "2026-12-08", ora_partenza: "09:30:00",
    origine: "Via Roma 1, Roma", destinazione: "Fiumicino FCO", cliente_nome: "Mario Rossi", agenzia: "Agenzia X", n_pax: 2,
  };
  it("riusa lo schema FDSE: targa normalizzata e orario di Roma", () => {
    const r = datiFoglioDaCorsa(corsa, { targa: "ab 123 cd", conducente: "Marco", partenzaTipo: "rimessa" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.dati.targa).toBe("AB123CD");
    expect(r.dati.corsa_id).toBe(corsa.id);
    expect(r.dati.partenza_prevista_at).toBe("2026-12-08T08:30:00.000Z");
    expect(r.dati.utente_nominativo).toBe("Mario Rossi");
    expect(r.dati.committente).toBe("Agenzia X");
  });
  it("targa non valida → errore", () => {
    expect(datiFoglioDaCorsa(corsa, { targa: "x", conducente: "Marco", partenzaTipo: "rimessa" }).ok).toBe(false);
  });
});

describe("dati dall'app", () => {
  it("valida posizione, km e istante", () => {
    expect(leggiDatiFdse({ posizione: { lat: 41.9, lng: 12.5, accuratezza: 8 }, km: 1000, targa: " AB123CD ", registratoIl: 5 })).toEqual({
      posizione: { lat: 41.9, lng: 12.5, accuratezza: 8 }, km: 1000, targa: "AB123CD", registratoIl: 5,
    });
  });
  it("istante del gesto dal ritardo in coda (indipendente dall'orologio del telefono)", () => {
    expect(leggiDatiFdse({ ritardoMs: 60_000, registratoIl: 1 }, 1_000_000).registratoIl).toBe(940_000);
  });
  it("scarta valori fuori range o di tipo sbagliato", () => {
    const d = leggiDatiFdse({ posizione: { lat: 200, lng: 12 }, km: "100", targa: "" });
    expect(d).toEqual({ posizione: null, km: null, targa: null, registratoIl: null });
  });
});

describe("messaggi", () => {
  it("esito registrato e assenza di tabelle", () => {
    const foglio = { id: "x", codice: "FDSE-2026-AAAA", stato: "in_servizio" as const, partenza_at: null, inizio_at: null, fine_at: null, arrivo_at: null, partenza_km: null };
    expect(messaggioEsito({ stato: "registrato", momento: "inizio", foglio })).toContain("FDSE-2026-AAAA");
    expect(messaggioEsito({ stato: "non_disponibile" })).toBeNull();
  });
});
