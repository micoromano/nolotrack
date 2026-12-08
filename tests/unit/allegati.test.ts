import { describe, it, expect } from "vitest";
import {
  analizzaChiave, chiaveAppartiene, costruisciChiave, DIMENSIONE_MAX, nomeFileSicuro, validaFile,
} from "@/lib/allegati";
import { configR2, urlFirmato, urlOggetto } from "@/lib/r2";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const E = "33333333-3333-4333-8333-333333333333";
const ID = "44444444-4444-4444-8444-444444444444";

describe("validazione file", () => {
  it("accetta immagini e PDF entro 10 MB", () => {
    expect(validaFile("image/jpeg", 1000)).toEqual({ ok: true });
    expect(validaFile("application/pdf", DIMENSIONE_MAX)).toEqual({ ok: true });
    expect(validaFile("image/heic", 5_000_000)).toEqual({ ok: true });
  });
  it("rifiuta tipi non ammessi, file vuoti e troppo grandi", () => {
    expect(validaFile("image/svg+xml", 100).ok).toBe(false);
    expect(validaFile("text/html", 100).ok).toBe(false);
    expect(validaFile("application/pdf", 0).ok).toBe(false);
    expect(validaFile("image/png", DIMENSIONE_MAX + 1).ok).toBe(false);
  });
});

describe("chiavi R2", () => {
  it("costruisce autista/entita/entita_id/uuid.ext", () => {
    expect(costruisciChiave(A, "spesa", E, "image/png", ID)).toBe(`${A}/spesa/${E}/${ID}.png`);
    expect(costruisciChiave(A, "fdse", E, "application/pdf", ID)).toBe(`${A}/fdse/${E}/${ID}.pdf`);
  });
  it("genera un uuid diverso a ogni chiamata", () => {
    expect(costruisciChiave(A, "corsa", E, "image/jpeg")).not.toBe(costruisciChiave(A, "corsa", E, "image/jpeg"));
  });
  it("rifiuta formati e identificativi non validi", () => {
    expect(() => costruisciChiave(A, "corsa", E, "text/plain", ID)).toThrow();
    expect(() => costruisciChiave("../etc", "corsa", E, "image/jpeg", ID)).toThrow();
  });
  it("verifica l'appartenenza della chiave", () => {
    const k = costruisciChiave(A, "carburante", E, "image/jpeg", ID);
    expect(chiaveAppartiene(k, A, "carburante", E, "image/jpeg")).toBe(true);
    expect(chiaveAppartiene(k, B, "carburante", E, "image/jpeg")).toBe(false); // altro autista
    expect(chiaveAppartiene(k, A, "spesa", E, "image/jpeg")).toBe(false); // altra entità
    expect(chiaveAppartiene(k, A, "carburante", ID, "image/jpeg")).toBe(false); // altro elemento
    expect(chiaveAppartiene(k, A, "carburante", E, "application/pdf")).toBe(false); // estensione diversa
  });
  it("non accetta chiavi manipolate", () => {
    expect(analizzaChiave(`${A}/corsa/${E}/../${ID}.jpg`)).toBeNull();
    expect(analizzaChiave(`${A}/utenti/${E}/${ID}.jpg`)).toBeNull();
    expect(analizzaChiave(`${A}/corsa/${E}/${ID}.exe`)).toBeNull();
  });
  it("ripulisce il nome file", () => {
    expect(nomeFileSicuro("C:\\\\scontrini\\\\ricevuta \"1\".pdf")).toBe("ricevuta 1.pdf");
    expect(nomeFileSicuro("../../x<script>.jpg")).toBe("xscript.jpg");
    expect(nomeFileSicuro("")).toBe("allegato");
  });
});

describe("R2", () => {
  it("non configurato se manca una variabile", () => {
    expect(configR2({ R2_ACCOUNT_ID: "a", R2_ACCESS_KEY_ID: "b", R2_SECRET_ACCESS_KEY: "c" })).toBeNull();
  });
  const cfg = configR2({ R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "AK", R2_SECRET_ACCESS_KEY: "SK", R2_BUCKET: "nolotrack" })!;
  it("URL dell'oggetto sull'endpoint dell'account", () => {
    expect(urlOggetto(cfg, `${A}/spesa/${E}/${ID}.jpg`)).toBe(`https://acc.r2.cloudflarestorage.com/nolotrack/${A}/spesa/${E}/${ID}.jpg`);
    const eu = configR2({ R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "AK", R2_SECRET_ACCESS_KEY: "SK", R2_BUCKET: "nolotrack", R2_JURISDICTION: "EU" })!;
    expect(urlOggetto(eu, `${A}/spesa/${E}/${ID}.jpg`)).toBe(`https://acc.eu.r2.cloudflarestorage.com/nolotrack/${A}/spesa/${E}/${ID}.jpg`);
  });
  it("URL presigned SigV4 con scadenza e Content-Type firmato per il PUT", async () => {
    const u = new URL(await urlFirmato(cfg, "PUT", `${A}/spesa/${E}/${ID}.jpg`, 300, { contentType: "image/jpeg" }));
    expect(u.searchParams.get("X-Amz-Algorithm")).toBe("AWS4-HMAC-SHA256");
    expect(u.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(u.searchParams.get("X-Amz-Credential")).toMatch(/^AK\/\d{8}\/auto\/s3\/aws4_request$/);
    expect(u.searchParams.get("X-Amz-SignedHeaders")).toBe("content-type;host");
    expect(u.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
  });
  it("URL di download con nome e tipo forzati", async () => {
    const u = new URL(await urlFirmato(cfg, "GET", `${A}/spesa/${E}/${ID}.pdf`, 600, { contentType: "application/pdf", nomeDownload: "scontrino.pdf" }));
    expect(u.searchParams.get("response-content-type")).toBe("application/pdf");
    expect(u.searchParams.get("response-content-disposition")).toContain("attachment");
    expect(u.searchParams.get("X-Amz-SignedHeaders")).toBe("host");
  });
});
