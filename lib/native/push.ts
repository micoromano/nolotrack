import { PushNotifications, type Token } from "@capacitor/push-notifications";
import { isNativo, piattaforma } from "./platform";
import { pushNativiDisponibili } from "./push-config";

/**
 * Registra il device per le notifiche push NATIVE (FCM su Android, APNs su iOS)
 * e salva il token su Supabase tramite /api/push/native.
 *
 * Le web push (service worker + VAPID) restano per il browser: nel WebView di
 * iOS non funzionano, per questo il guscio usa i push nativi.
 *
 * `onApri` viene chiamata quando l'utente tocca una notifica, con l'URL
 * interno (es. "/dashboard/corse") da aprire.
 */
export async function registraPushNativi(onApri: (url: string) => void): Promise<() => void> {
  if (!isNativo()) return () => {};
  // APK Android senza Firebase: register() farebbe chiudere l'app
  if (!pushNativiDisponibili(piattaforma(), navigator.userAgent)) {
    console.warn("Push nativi non configurati in questa build (manca google-services.json)");
    return () => {};
  }

  const handles = await Promise.all([
    PushNotifications.addListener("registration", async (token: Token) => {
      try {
        await fetch("/api/push/native", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token: token.value, piattaforma: piattaforma() }),
        });
      } catch {
        // non critico: riprova al prossimo avvio
      }
    }),
    PushNotifications.addListener("registrationError", (err) => {
      console.warn("Registrazione push nativa fallita:", err.error);
    }),
    PushNotifications.addListener("pushNotificationActionPerformed", (azione) => {
      const url = azione.notification.data?.url;
      if (typeof url === "string" && url.startsWith("/")) onApri(url);
    }),
  ]);

  let permessi = await PushNotifications.checkPermissions();
  if (permessi.receive === "prompt" || permessi.receive === "prompt-with-rationale") {
    permessi = await PushNotifications.requestPermissions();
  }
  if (permessi.receive === "granted") {
    await PushNotifications.register();
  }

  return () => {
    handles.forEach((h) => h.remove());
  };
}
