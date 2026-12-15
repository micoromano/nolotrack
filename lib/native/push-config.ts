/**
 * Marcatore aggiunto allo user agent del guscio Android quando l'APK è
 * compilato con google-services.json (Firebase). Senza Firebase la
 * registrazione push nativa fa chiudere l'app, quindi la saltiamo.
 * Usato da capacitor.config.ts (build) e lib/native/push.ts (runtime).
 */
export const MARCATORE_FCM = "NoloTrackFCM";

export function pushNativiDisponibili(piattaforma: "ios" | "android" | "web", userAgent: string): boolean {
  if (piattaforma === "ios") return true; // APNs non dipende da Firebase
  if (piattaforma === "android") return userAgent.includes(MARCATORE_FCM);
  return false;
}
