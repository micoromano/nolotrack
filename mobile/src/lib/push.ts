import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { Platform } from "react-native";
import { chiamaApi } from "./api";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

/**
 * Chiede il permesso, ottiene l'Expo push token e lo registra sul server
 * (/api/mobile/push-token). Expo inoltra a FCM/APNs: le credenziali native
 * si caricano una volta su EAS (`eas credentials`), non servono sul server.
 */
export async function registraPush(): Promise<string | null> {
  if (!Device.isDevice) return null; // i simulatori non ricevono push

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("servizi", {
      name: "Servizi",
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#0078d4",
    });
  }

  const { status: attuale } = await Notifications.getPermissionsAsync();
  let stato = attuale;
  if (attuale !== "granted") {
    stato = (await Notifications.requestPermissionsAsync()).status;
  }
  if (stato !== "granted") return null;

  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) {
    console.warn("EAS projectId mancante: esegui `npx eas-cli@latest init` in mobile/");
    return null;
  }

  try {
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await chiamaApi("/api/mobile/push-token", { token, piattaforma: Platform.OS });
    tokenRegistrato = token;
    return token;
  } catch (e) {
    console.warn("Registrazione push fallita:", e);
    return null;
  }
}

let tokenRegistrato: string | null = null;

/** Al logout: scollega il device, così un altro autista può usarlo. */
export async function deregistraPush(): Promise<void> {
  if (!tokenRegistrato) return;
  await chiamaApi("/api/mobile/push-token", { token: tokenRegistrato }, "DELETE").catch(() => {});
  tokenRegistrato = null;
}

/** Dato il payload di una notifica, ritorna la schermata da aprire. */
export function destinazioneNotifica(data: Record<string, unknown> | undefined): string {
  const corsaId = data?.corsaId;
  if (typeof corsaId === "string" && /^[0-9a-f-]{36}$/i.test(corsaId)) return `/corsa/${corsaId}`;
  return "/";
}
