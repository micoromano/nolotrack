import type { CapacitorConfig } from "@capacitor/cli";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { MARCATORE_FCM } from "./lib/native/push-config";

// Push nativi Android: senza google-services.json, PushNotifications.register()
// fa chiudere l'app ("Default FirebaseApp is not initialized"). Se il file c'è,
// lo segnaliamo alla parte web nello user agent (vedi lib/native/push.ts).
const fcmConfigurato = existsSync(join(process.cwd(), "android", "app", "google-services.json"));

// NoloTrack ha pagine server-rendered, API routes e Supabase server components:
// NON è un sito statico, quindi non usiamo `next export`. Il guscio nativo
// carica direttamente il deploy web reale (Vercel) tramite `server.url`,
// riusando il 100% del codice esistente. Vedi docs/app-mobile.md.
//
// NEXT_PUBLIC_APP_URL è già documentata in CLAUDE.md come origine pubblica
// dell'app (usata per link email/invito, callback WhatsApp, canonical/OG).
// Qui viene riletta per puntare il guscio nativo allo stesso deploy.
const serverUrl =
  process.env.NEXT_PUBLIC_APP_URL ||
  // Dominio di produzione. Non usare *.vercel.app: è protetto dal login
  // Vercel (SSO) e il WebView mostrerebbe quella pagina. nolotrack.it
  // reindirizza a www, quindi puntiamo direttamente lì.
  "https://www.nolotrack.it";

const config: CapacitorConfig = {
  android: fcmConfigurato ? { appendUserAgent: MARCATORE_FCM } : {},
  appId: "com.nolotrack.app",
  appName: "NoloTrack",
  webDir: "public",
  server: {
    url: serverUrl,
    androidScheme: "https",
    // Pagina locale (inclusa nel bundle nativo) mostrata se il deploy non è
    // raggiungibile: niente schermata bianca/errore del WebView quando manca rete.
    errorPath: "offline.html",
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1500,
      launchAutoHide: true,
      backgroundColor: "#1f1f1f",
      showSpinner: false,
    },
    PushNotifications: {
      presentationOptions: ["badge", "sound", "alert"],
    },
  },
};

export default config;
