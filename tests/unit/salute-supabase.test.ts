import { describe, expect, it, vi } from "vitest";
import {
  creaFetchConRiprova,
  daRiprovare,
  erroreServizioAuth,
  percorsoSicuro,
  puoAvvisare,
} from "@/lib/salute-supabase";

const risposta = (status: number) => new Response(status === 200 ? "[]" : "<title>526</title>", { status });
const senzaAttese = { attese: [0, 0, 0], dorme: async () => {} };

describe("daRiprovare", () => {
  it("ripete sempre i codici in cui l'origine non è stata raggiunta", () => {
    expect(daRiprovare(526, "POST")).toBe(true);
    expect(daRiprovare(521, "PATCH")).toBe(true);
  });
  it("ripete gli altri transitori solo in lettura", () => {
    expect(daRiprovare(503, "GET")).toBe(true);
    expect(daRiprovare(503, "POST")).toBe(false);
    expect(daRiprovare(522, "post")).toBe(false);
  });
  it("non ripete errori applicativi", () => {
    expect(daRiprovare(400, "GET")).toBe(false);
    expect(daRiprovare(401, "GET")).toBe(false);
    expect(daRiprovare(500, "GET")).toBe(false);
  });
});

describe("creaFetchConRiprova", () => {
  it("riprova il 526 finché Supabase si risveglia", async () => {
    const base = vi.fn()
      .mockResolvedValueOnce(risposta(526))
      .mockResolvedValueOnce(risposta(526))
      .mockResolvedValueOnce(risposta(200));
    const suEsaurito = vi.fn();
    const f = creaFetchConRiprova({ fetchBase: base, suEsaurito, ...senzaAttese });
    const res = await f("https://x.supabase.co/rest/v1/corse", { method: "GET" });
    expect(res.status).toBe(200);
    expect(base).toHaveBeenCalledTimes(3);
    expect(suEsaurito).not.toHaveBeenCalled();
  });

  it("dopo l'ultimo tentativo restituisce l'errore e lo segnala", async () => {
    const base = vi.fn().mockImplementation(async () => risposta(526));
    const suEsaurito = vi.fn();
    const f = creaFetchConRiprova({ fetchBase: base, suEsaurito, ...senzaAttese });
    const res = await f("https://x.supabase.co/auth/v1/user");
    expect(res.status).toBe(526);
    expect(base).toHaveBeenCalledTimes(4);
    expect(suEsaurito).toHaveBeenCalledWith(expect.objectContaining({ status: 526, metodo: "GET", tentativi: 4 }));
  });

  it("non ripete una scrittura con 503 (potrebbe essere arrivata)", async () => {
    const base = vi.fn().mockImplementation(async () => risposta(503));
    const f = creaFetchConRiprova({ fetchBase: base, ...senzaAttese });
    const res = await f("https://x.supabase.co/rest/v1/corse", { method: "POST", body: "{}" });
    expect(res.status).toBe(503);
    expect(base).toHaveBeenCalledTimes(1);
  });

  it("ripete gli errori di rete solo in lettura", async () => {
    const base = vi.fn().mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce(risposta(200));
    const f = creaFetchConRiprova({ fetchBase: base, ...senzaAttese });
    expect((await f("https://x.supabase.co/rest/v1/corse")).status).toBe(200);

    const post = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    const g = creaFetchConRiprova({ fetchBase: post, ...senzaAttese });
    await expect(g("https://x.supabase.co/rest/v1/corse", { method: "POST", body: "{}" })).rejects.toThrow("fetch failed");
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("passa subito le risposte normali", async () => {
    const base = vi.fn().mockResolvedValue(risposta(200));
    const f = creaFetchConRiprova({ fetchBase: base, ...senzaAttese });
    await f("https://x.supabase.co/rest/v1/corse");
    expect(base).toHaveBeenCalledTimes(1);
  });
});

describe("erroreServizioAuth", () => {
  it("riconosce Supabase giù", () => {
    expect(erroreServizioAuth({ name: "AuthRetryableFetchError", status: 0 })).toBe(true);
    expect(erroreServizioAuth({ name: "AuthUnknownError" })).toBe(true);
    expect(erroreServizioAuth({ name: "Error", status: 526 })).toBe(true);
  });
  it("non confonde la sessione mancante o scaduta con un guasto", () => {
    expect(erroreServizioAuth({ name: "AuthSessionMissingError", status: 400 })).toBe(false);
    expect(erroreServizioAuth({ name: "AuthApiError", status: 403 })).toBe(false);
    expect(erroreServizioAuth(null)).toBe(false);
  });
});

describe("puoAvvisare / percorsoSicuro", () => {
  it("limita le mail a una ogni intervallo", () => {
    expect(puoAvvisare(1_000_000, 0, 1000)).toBe(true);
    expect(puoAvvisare(1_000_500, 1_000_000, 1000)).toBe(false);
  });
  it("accetta solo percorsi interni", () => {
    expect(percorsoSicuro("/dashboard/corse?mese=2026-12")).toBe("/dashboard/corse?mese=2026-12");
    expect(percorsoSicuro("//evil.com")).toBe("/dashboard");
    expect(percorsoSicuro("https://evil.com")).toBe("/dashboard");
    expect(percorsoSicuro("/\\evil.com")).toBe("/dashboard");
    expect(percorsoSicuro(undefined)).toBe("/dashboard");
  });
});
