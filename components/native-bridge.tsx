"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { App } from "@capacitor/app";
import { Network } from "@capacitor/network";
import { StatusBar, Style } from "@capacitor/status-bar";
import { SplashScreen } from "@capacitor/splash-screen";
import { WifiSlash } from "@phosphor-icons/react";
import { isNativo, piattaforma } from "@/lib/native/platform";
import { registraPushNativi } from "@/lib/native/push";
import { completaLoginNativo } from "@/lib/native/oauth";
import { createClient } from "@/lib/supabase/client";

/**
 * Integrazione con il guscio nativo Capacitor. Non fa nulla nel browser.
 * - status bar scura coerente col tema
 * - tasto "indietro" Android: naviga indietro, esce solo dalla home
 * - push nativi (FCM/APNs) con apertura della pagina dalla notifica
 * - banner quando il dispositivo va offline
 * - ritorno dal login Google (deep link com.nolotrack.app://auth/callback)
 */
export default function NativeBridge() {
  const router = useRouter();
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (!isNativo()) return;
    const pulizie: Array<() => void> = [];

    SplashScreen.hide().catch(() => {});
    StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
    if (piattaforma() === "android") {
      StatusBar.setBackgroundColor({ color: "#1c1c1c" }).catch(() => {});
    }

    App.addListener("backButton", ({ canGoBack }) => {
      if (canGoBack && window.location.pathname !== "/dashboard") window.history.back();
      else App.exitApp();
    }).then((h) => pulizie.push(() => h.remove()));

    Network.getStatus().then((s) => setOffline(!s.connected));
    Network.addListener("networkStatusChange", (s) => setOffline(!s.connected)).then((h) =>
      pulizie.push(() => h.remove())
    );

    App.addListener("appUrlOpen", async ({ url }) => {
      const destinazione = await completaLoginNativo(createClient(), url);
      if (!destinazione) return;
      router.replace(destinazione);
      router.refresh();
    }).then((h) => pulizie.push(() => h.remove()));

    registraPushNativi((url) => router.push(url)).then((stop) => pulizie.push(stop));

    return () => pulizie.forEach((f) => f());
  }, [router]);

  if (!offline) return null;
  return (
    <div className="fixed top-0 inset-x-0 z-[60] flex items-center justify-center gap-2 bg-amber-500 text-black text-xs font-medium py-1.5 pt-[max(0.375rem,env(safe-area-inset-top))]">
      <WifiSlash size={14} weight="fill" />
      Sei offline — le modifiche non verranno salvate finché la rete non torna
    </div>
  );
}
