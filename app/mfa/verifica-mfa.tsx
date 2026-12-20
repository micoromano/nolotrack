"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, Warning, SignOut, Key } from "@phosphor-icons/react";
import { createClient } from "@/lib/supabase/client";
import { isoDataLocale } from "@/lib/utils";

const inputClass =
  "w-full bg-surface-container-lowest border border-border-subtle text-foreground font-mono text-2xl tracking-[0.5em] text-center py-3 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition-all";

interface Attivazione {
  factorId: string;
  qr: string;
  segreto: string;
}

/**
 * Verifica in due passaggi con app di autenticazione (TOTP: Google
 * Authenticator, Microsoft Authenticator, 1Password…).
 *  - "attiva": admin senza secondo fattore → QR da inquadrare + primo codice
 *  - "verifica": utente con fattore attivo → codice a 6 cifre
 */
export default function VerificaMfa({
  modalita,
  destinazione,
  email,
}: {
  modalita: "attiva" | "verifica";
  destinazione: string;
  email: string;
}) {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [attivazione, setAttivazione] = useState<Attivazione | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [codice, setCodice] = useState("");
  const [errore, setErrore] = useState("");
  const [caricamento, setCaricamento] = useState(true);
  const [invio, setInvio] = useState(false);
  const avviato = useRef(false);

  useEffect(() => {
    if (avviato.current) return;
    avviato.current = true;

    (async () => {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) {
        setErrore(error.message);
        setCaricamento(false);
        return;
      }
      const verificato = data.totp.find(f => f.status === "verified");
      if (verificato) {
        setFactorId(verificato.id);
        setCaricamento(false);
        return;
      }
      if (modalita === "verifica") {
        setErrore("Nessun fattore attivo trovato. Ricarica la pagina.");
        setCaricamento(false);
        return;
      }
      // Rimuove eventuali attivazioni lasciate a metà prima di crearne una nuova
      for (const f of data.all.filter(f => f.status === "unverified")) {
        await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const enroll = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `NoloTrack ${isoDataLocale(new Date())}` });
      if (enroll.error) {
        setErrore(
          /disabled|not enabled/i.test(enroll.error.message)
            ? "La verifica in due passaggi (TOTP) non è abilitata nel progetto Supabase: attivala in Authentication → Multi-Factor."
            : enroll.error.message,
        );
      } else {
        setFactorId(enroll.data.id);
        setAttivazione({
          factorId: enroll.data.id,
          qr: enroll.data.totp.qr_code,
          segreto: enroll.data.totp.secret,
        });
      }
      setCaricamento(false);
    })();
  }, [supabase, modalita]);

  async function conferma(e: React.FormEvent) {
    e.preventDefault();
    if (!factorId) return;
    setErrore("");
    setInvio(true);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: codice.trim() });
    if (error) {
      setErrore(/invalid|expired/i.test(error.message) ? "Codice non valido o scaduto. Riprova con quello attuale." : error.message);
      setCodice("");
      setInvio(false);
      return;
    }
    router.replace(destinazione);
    router.refresh();
  }

  async function esci() {
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  const qrSrc = attivazione
    ? attivazione.qr.startsWith("data:") ? attivazione.qr : `data:image/svg+xml;utf-8,${encodeURIComponent(attivazione.qr)}`
    : null;

  return (
    <main className="public-shell flex min-h-dvh items-center justify-center bg-background p-4 sm:p-6">
      <div className="glass-card w-full max-w-md space-y-5 rounded-2xl border-primary/22 p-5 sm:p-8">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-primary/15 text-primary">
            <ShieldCheck size={20} weight="fill" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">Verifica in due passaggi</h1>
            <p className="text-xs text-on-surface-variant truncate">{email}</p>
          </div>
        </div>

        {caricamento && <p className="text-sm text-on-surface-variant">Caricamento…</p>}

        {!caricamento && attivazione && (
          <div className="space-y-3">
            <p className="text-sm text-on-surface-variant">
              Gli account amministratore richiedono un secondo fattore. Inquadra il codice con un&apos;app di
              autenticazione (Google Authenticator, Microsoft Authenticator, 1Password…) e inserisci il codice a 6 cifre.
            </p>
            {qrSrc && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qrSrc} alt="QR code per l'app di autenticazione" width={200} height={200} className="mx-auto rounded-lg bg-white p-2" />
            )}
            <details className="text-xs text-on-surface-variant">
              <summary className="cursor-pointer flex items-center gap-1"><Key size={12} weight="bold" /> Non riesci a inquadrarlo?</summary>
              <p className="mt-2">Inserisci a mano questa chiave nell&apos;app:</p>
              <code className="block mt-1 font-mono text-foreground break-all select-all">{attivazione.segreto}</code>
            </details>
          </div>
        )}

        {!caricamento && !attivazione && factorId && (
          <p className="text-sm text-on-surface-variant">Inserisci il codice a 6 cifre generato dalla tua app di autenticazione.</p>
        )}

        {!caricamento && factorId && (
          <form onSubmit={conferma} className="space-y-4">
            <label htmlFor="mfa-codice" className="block text-sm font-semibold">Codice di verifica</label>
            <input
              id="mfa-codice"
              value={codice}
              onChange={e => setCodice(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="000000"
              className={inputClass}
              autoFocus
              required
              pattern="\d{6}"
            />
            <button
              type="submit"
              disabled={invio || codice.length !== 6}
              className="w-full bg-primary text-primary-foreground text-sm font-semibold min-h-12 rounded-lg hover:bg-primary/85 disabled:opacity-50"
            >
              {invio ? "Verifica…" : attivazione ? "Attiva e continua" : "Verifica e continua"}
            </button>
          </form>
        )}

        {errore && (
          <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive">
            <Warning size={14} weight="fill" className="mt-0.5 shrink-0" /> {errore}
          </p>
        )}

        <button type="button" onClick={esci} className="w-full flex items-center justify-center gap-1.5 text-xs text-on-surface-variant hover:text-foreground">
          <SignOut size={13} weight="bold" /> Esci
        </button>
      </div>
    </main>
  );
}
