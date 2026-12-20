"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import Image from "next/image";
import romaSera from "../images/roma-sera.webp";
import Link from "next/link";
import { Car, Eye, EyeSlash, Warning } from "@phosphor-icons/react";
import { isNativo } from "@/lib/native/platform";
import { accediConGoogleNativo } from "@/lib/native/oauth";

const inputClass =
  "min-h-12 w-full rounded-lg border border-border bg-background px-3 text-base text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mostraPassword, setMostraPassword] = useState(false);
  const [errore, setErrore] = useState("");
  const [caricamento, setCaricamento] = useState(false);
  const router = useRouter();
  const supabase = createClient();

  // Errore dal ritorno del login Google nell'app (components/native-bridge.tsx)
  useEffect(() => {
    const msg = new URLSearchParams(window.location.search).get("errore");
    if (msg) setErrore(msg.slice(0, 200));
  }, []);

  async function accedi(e: React.FormEvent) {
    e.preventDefault();
    setCaricamento(true);
    setErrore("");
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setErrore("Credenziali non valide.");
      setCaricamento(false);
      return;
    }
    router.push("/dashboard");
    router.refresh();
  }

  async function accediConGoogle() {
    setErrore("");
    if (isNativo()) {
      // App: Google non accetta l'OAuth nella WebView → browser di sistema + ritorno via deep link
      const err = await accediConGoogleNativo(supabase);
      if (err) setErrore(err);
      return;
    }
    await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${location.origin}/auth/callback` },
    });
  }

  return (
    <main className="public-shell grid min-h-dvh content-start bg-background lg:grid-cols-[43fr_57fr] lg:content-stretch">
      <div className="relative flex h-36 flex-col justify-between overflow-hidden border-b border-border-subtle bg-sidebar p-5 sm:h-48 lg:h-auto lg:min-h-dvh lg:border-r lg:border-b-0 lg:p-10">
        <Image
          src={romaSera}
          alt=""
          fill
          sizes="(min-width: 1024px) 43vw, 100vw"
          className="object-cover object-[50%_64%] lg:object-center"
        />
        <div className="absolute inset-0 bg-linear-to-b from-black/50 via-transparent to-black/65" />
        <Link href="/" className="relative flex w-fit items-center gap-2.5 rounded-lg text-xl font-extrabold tracking-tight text-white lg:text-3xl">
          <span className="brand-mark"><Car size={18} weight="fill" aria-hidden /></span>
          NoloTrack
        </Link>
        <p className="relative hidden text-lg font-medium text-white lg:block">Gestione flotta e servizio NCC</p>
      </div>

      <div className="flex items-center justify-center px-4 py-6 sm:px-10 sm:py-10">
        <div className="glass-card w-full max-w-md rounded-2xl p-5 sm:p-8 lg:max-w-lg">
          <h1 className="mb-8 text-3xl font-bold tracking-tight sm:text-4xl">Accedi a NoloTrack</h1>
          <form onSubmit={accedi} className="space-y-5">
            <div className="space-y-2">
              <label htmlFor="login-email" className="text-sm font-semibold">Email</label>
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                className={inputClass}
              />
            </div>
            <div className="space-y-2">
              <label htmlFor="login-password" className="text-sm font-semibold">Password</label>
              <div className="relative">
                <input
                  id="login-password"
                  type={mostraPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  className={`${inputClass} pr-12`}
                />
                <button
                  type="button"
                  aria-label={mostraPassword ? "Nascondi password" : "Mostra password"}
                  onClick={() => setMostraPassword(!mostraPassword)}
                  className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-lg text-on-surface-variant hover:text-foreground"
                >
                  {mostraPassword ? <EyeSlash size={19} aria-hidden /> : <Eye size={19} aria-hidden />}
                </button>
              </div>
            </div>
            {errore && (
              <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
                <Warning size={16} weight="fill" aria-hidden /> {errore}
              </p>
            )}
            <button type="submit" disabled={caricamento} className="min-h-12 w-full rounded-lg bg-primary px-4 font-semibold text-primary-foreground transition-colors hover:bg-primary/85 disabled:opacity-50">
              {caricamento ? "Accesso in corso…" : "Accedi"}
            </button>
          </form>
          <div className="my-6 flex items-center gap-4 text-sm text-on-surface-variant">
            <span className="h-px flex-1 bg-border" aria-hidden />
            oppure
            <span className="h-px flex-1 bg-border" aria-hidden />
          </div>
          <button type="button" onClick={accediConGoogle} className="flex min-h-12 w-full items-center justify-center gap-3 rounded-lg border border-border px-4 font-semibold transition-colors hover:bg-muted">
            <GoogleIcon />
            Accedi con Google
          </button>
          <Link href="/" className="mx-auto mt-7 block w-fit rounded-sm text-sm font-medium text-primary underline underline-offset-4">
            Torna al sito
          </Link>
        </div>
      </div>
    </main>
  );
}

function GoogleIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
    </svg>
  );
}
