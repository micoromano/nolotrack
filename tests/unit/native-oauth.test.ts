import { describe, it, expect } from "vitest";
import { leggiRitornoOAuth, REDIRECT_NATIVO } from "@/lib/native/oauth";

describe("ritorno OAuth nell'app", () => {
  it("ignora gli URL che non sono il ritorno del login", () => {
    expect(leggiRitornoOAuth("https://www.nolotrack.it/dashboard")).toBeNull();
    expect(leggiRitornoOAuth("com.nolotrack.app://altro")).toBeNull();
  });
  it("estrae il codice PKCE", () => {
    expect(leggiRitornoOAuth(`${REDIRECT_NATIVO}?code=abc-123`)).toEqual({ tipo: "codice", codice: "abc-123" });
  });
  it("riporta gli errori in query o nel fragment", () => {
    expect(leggiRitornoOAuth(`${REDIRECT_NATIVO}?error=access_denied&error_description=Annullato`))
      .toEqual({ tipo: "errore", messaggio: "Annullato" });
    expect(leggiRitornoOAuth(`${REDIRECT_NATIVO}#error=server_error`))
      .toEqual({ tipo: "errore", messaggio: "server_error" });
  });
  it("segnala la mancanza del codice", () => {
    expect(leggiRitornoOAuth(REDIRECT_NATIVO)).toEqual({ tipo: "errore", messaggio: "Codice di accesso mancante" });
  });
});

import { ritornoGiaGestito, segnaRitornoGestito } from "@/lib/native/oauth";

describe("ritorno OAuth gestito una sola volta", () => {
  it("ricorda gli URL già gestiti", () => {
    const mem = new Map<string, string>();
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const url = `${REDIRECT_NATIVO}?code=xyz`;
    expect(ritornoGiaGestito(url, storage)).toBe(false);
    segnaRitornoGestito(url, storage);
    expect(ritornoGiaGestito(url, storage)).toBe(true);
    expect(ritornoGiaGestito(`${REDIRECT_NATIVO}?code=altro`, storage)).toBe(false);
  });
  it("senza storage non blocca", () => {
    expect(ritornoGiaGestito("x", null)).toBe(false);
    expect(() => segnaRitornoGestito("x", null)).not.toThrow();
  });
});
