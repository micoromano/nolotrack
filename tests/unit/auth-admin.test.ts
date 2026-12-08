import { describe, it, expect } from "vitest";
import { destinazioneSicura, valutaMfa } from "@/lib/auth-admin";

describe("verifica in due passaggi", () => {
  it("sessione aal2: accesso consentito", () => {
    expect(valutaMfa({ currentLevel: "aal2", nextLevel: "aal2" }, true)).toEqual({ stato: "ok" });
  });

  it("admin senza secondo fattore: deve attivarlo", () => {
    expect(valutaMfa({ currentLevel: "aal1", nextLevel: "aal1" }, true)).toEqual({ stato: "da_attivare" });
  });

  it("chi ha un fattore attivo deve verificarlo, admin o no", () => {
    expect(valutaMfa({ currentLevel: "aal1", nextLevel: "aal2" }, true)).toEqual({ stato: "da_verificare" });
    expect(valutaMfa({ currentLevel: "aal1", nextLevel: "aal2" }, false)).toEqual({ stato: "da_verificare" });
  });

  it("autista senza secondo fattore: accesso consentito", () => {
    expect(valutaMfa({ currentLevel: "aal1", nextLevel: "aal1" }, false)).toEqual({ stato: "ok" });
  });
});

describe("destinazione dopo la verifica", () => {
  it("accetta solo percorsi della dashboard", () => {
    expect(destinazioneSicura("/dashboard/admin/utenti")).toBe("/dashboard/admin/utenti");
    expect(destinazioneSicura("/dashboard")).toBe("/dashboard");
    expect(destinazioneSicura(["/dashboard/stipendio", "/x"])).toBe("/dashboard/stipendio");
  });

  it("rifiuta redirect esterni o malformati", () => {
    expect(destinazioneSicura("https://evil.example")).toBe("/dashboard");
    expect(destinazioneSicura("//evil.example/dashboard")).toBe("/dashboard");
    expect(destinazioneSicura("/dashboard/../login")).toBe("/dashboard");
    expect(destinazioneSicura("/dashboardx")).toBe("/dashboard");
    expect(destinazioneSicura(undefined)).toBe("/dashboard");
  });
});
