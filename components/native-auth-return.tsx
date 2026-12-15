"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { App } from "@capacitor/app";
import { isNativo } from "@/lib/native/platform";
import { completaLoginNativo } from "@/lib/native/oauth";
import { createClient } from "@/lib/supabase/client";

/**
 * Ritorno dal login Google nell'app (deep link com.nolotrack.app://auth/callback).
 * Montato nel layout PRINCIPALE: il ritorno arriva mentre la WebView è su /login,
 * dove il layout della dashboard (e quindi NativeBridge) non c'è.
 * Gestisce sia l'app già aperta (evento appUrlOpen) sia l'avvio a freddo
 * (getLaunchUrl); completaLoginNativo evita di scambiare due volte lo stesso codice.
 * Non fa nulla nel browser.
 */
export default function NativeAuthReturn() {
  const router = useRouter();

  useEffect(() => {
    if (!isNativo()) return;
    let attivo = true;

    async function gestisci(url: string | undefined) {
      if (!url) return;
      const destinazione = await completaLoginNativo(createClient(), url);
      if (!attivo || !destinazione) return;
      router.replace(destinazione);
      router.refresh();
    }

    const ascolto = App.addListener("appUrlOpen", ({ url }) => gestisci(url));
    App.getLaunchUrl()
      .then((r) => gestisci(r?.url))
      .catch(() => {});

    return () => {
      attivo = false;
      ascolto.then((h) => h.remove()).catch(() => {});
    };
  }, [router]);

  return null;
}
