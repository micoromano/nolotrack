import { describe, expect, it } from "vitest";
import {
  confermaValida,
  normalizzaMotivo,
  pianoCancellazione,
  prefissoR2Utente,
  scadenzaRichiesta,
} from "@/lib/cancellazione";
import { cronAutorizzato, selezionaOrfani } from "@/lib/pulizia-r2";
import { interpretaLista } from "@/lib/r2";

const ID = "11111111-2222-3333-4444-555555555555";

describe("cancellazione account", () => {
  it("elimina se non ci sono dati FDSE, anonimizza altrimenti", () => {
    expect(pianoCancellazione({ eAdminCorrente: true, eStessoUtente: false, haDatiFdse: false })).toEqual({ tipo: "esegui", esito: "eliminato" });
    expect(pianoCancellazione({ eAdminCorrente: true, eStessoUtente: false, haDatiFdse: true })).toEqual({ tipo: "esegui", esito: "anonimizzato" });
  });

  it("rifiuta se non admin o se l'admin cancella sé stesso", () => {
    expect(pianoCancellazione({ eAdminCorrente: false, eStessoUtente: false, haDatiFdse: false }).tipo).toBe("rifiuta");
    expect(pianoCancellazione({ eAdminCorrente: true, eStessoUtente: true, haDatiFdse: false }).tipo).toBe("rifiuta");
  });

  it("valida la parola di conferma", () => {
    expect(confermaValida("ELIMINA")).toBe(true);
    expect(confermaValida(" elimina ")).toBe(true);
    expect(confermaValida("elimin")).toBe(false);
    expect(confermaValida(undefined)).toBe(false);
  });

  it("normalizza il motivo", () => {
    expect(normalizzaMotivo("  ")).toBeNull();
    expect(normalizzaMotivo(42)).toBeNull();
    expect(normalizzaMotivo("x".repeat(2000))).toHaveLength(1000);
  });

  it("scadenza a 30 giorni", () => {
    expect(scadenzaRichiesta("2026-12-01T10:00:00Z").toISOString()).toBe("2026-12-31T10:00:00.000Z");
  });

  it("prefisso R2 solo per uuid validi", () => {
    expect(prefissoR2Utente(ID)).toBe(`${ID}/`);
    expect(() => prefissoR2Utente("../altro")).toThrow();
    expect(() => prefissoR2Utente("")).toThrow();
  });
});

describe("pulizia orfani R2", () => {
  const ora = new Date("2026-12-09T03:00:00Z");
  const vecchio = new Date("2026-12-07T03:00:00Z");
  const recente = new Date("2026-12-09T02:30:00Z");

  it("seleziona solo file vecchi e non registrati", () => {
    const oggetti = [
      { chiave: "a", modificato: vecchio, dimensione: 1 },
      { chiave: "b", modificato: vecchio, dimensione: 1 },
      { chiave: "c", modificato: recente, dimensione: 1 },
    ];
    expect(selezionaOrfani(oggetti, new Set(["a"]), ora).map(o => o.chiave)).toEqual(["b"]);
  });

  it("autorizza il cron solo con il segreto giusto", () => {
    const segreto = "s".repeat(32);
    expect(cronAutorizzato(`Bearer ${segreto}`, segreto)).toBe(true);
    expect(cronAutorizzato(`Bearer altro`, segreto)).toBe(false);
    expect(cronAutorizzato(null, segreto)).toBe(false);
    expect(cronAutorizzato("Bearer ", undefined)).toBe(false);
    expect(cronAutorizzato("Bearer corto", "corto")).toBe(false);
  });

  it("interpreta ListObjectsV2 con paginazione ed entità XML", () => {
    const xml = `<?xml version="1.0"?><ListBucketResult>
      <IsTruncated>true</IsTruncated><NextContinuationToken>tok&amp;1</NextContinuationToken>
      <Contents><Key>${ID}/spesa/x/a&amp;b.jpg</Key><LastModified>2026-12-07T03:00:00.000Z</LastModified><Size>123</Size></Contents>
      <Contents><Key>${ID}/corsa/y/c.pdf</Key><LastModified>2026-12-08T03:00:00.000Z</LastModified><Size>9</Size></Contents>
    </ListBucketResult>`;
    const r = interpretaLista(xml);
    expect(r.prossimo).toBe("tok&1");
    expect(r.oggetti).toHaveLength(2);
    expect(r.oggetti[0]).toEqual({ chiave: `${ID}/spesa/x/a&b.jpg`, dimensione: 123, modificato: new Date("2026-12-07T03:00:00.000Z") });
    expect(interpretaLista("<ListBucketResult><IsTruncated>false</IsTruncated></ListBucketResult>")).toEqual({ oggetti: [], prossimo: null });
  });
});
