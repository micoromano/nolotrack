import { describe, expect, it } from "vitest";
import { valutaTransizione, isAzione, testoClienteInizio } from "@/lib/servizio";

describe("macchina a stati servizio", () => {
  it("applica le transizioni nell'ordine corretto", () => {
    expect(valutaTransizione("da_iniziare", "inizio")).toEqual({ tipo: "applica", nuovoStato: "in_corso" });
    expect(valutaTransizione("in_corso", "fine_corsa")).toEqual({ tipo: "applica", nuovoStato: "attesa_pagamento" });
    expect(valutaTransizione("attesa_pagamento", "pagamento")).toEqual({ tipo: "applica", nuovoStato: "pagato" });
    expect(valutaTransizione("pagato", "fine_servizio")).toEqual({ tipo: "applica", nuovoStato: "completato" });
  });

  it("tratta stato null come da_iniziare", () => {
    expect(valutaTransizione(null, "inizio")).toEqual({ tipo: "applica", nuovoStato: "in_corso" });
  });

  it("è idempotente per azioni già applicate (retry coda offline)", () => {
    expect(valutaTransizione("in_corso", "inizio")).toEqual({ tipo: "gia_fatto" });
    expect(valutaTransizione("completato", "pagamento")).toEqual({ tipo: "gia_fatto" });
  });

  it("rifiuta salti di stato", () => {
    expect(valutaTransizione("da_iniziare", "fine_servizio").tipo).toBe("non_valida");
    expect(valutaTransizione("in_corso", "pagamento").tipo).toBe("non_valida");
  });

  it("valida i nomi delle azioni", () => {
    expect(isAzione("inizio")).toBe(true);
    expect(isAzione("toString")).toBe(false);
    expect(isAzione(42)).toBe(false);
  });

  it("compone il messaggio al cliente", () => {
    expect(testoClienteInizio("Rossi", "Fiumicino", "Roma")).toContain("Rossi");
    expect(testoClienteInizio(null, "A", "B")).toMatch(/^Buongiorno, /);
  });
});
