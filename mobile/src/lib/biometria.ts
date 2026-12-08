import * as LocalAuthentication from "expo-local-authentication";
import { leggi, scrivi } from "./archivio";

const CHIAVE = "nolotrack.biometria";
/** Dopo quanto tempo in background l'app si blocca di nuovo. */
export const BLOCCO_DOPO_MS = 2 * 60 * 1000;

export function biometriaAttiva(): boolean {
  return leggi<boolean>(CHIAVE, false);
}

export function impostaBiometria(attiva: boolean): void {
  scrivi(CHIAVE, attiva);
}

export async function biometriaDisponibile(): Promise<boolean> {
  const [hardware, registrata] = await Promise.all([
    LocalAuthentication.hasHardwareAsync(),
    LocalAuthentication.isEnrolledAsync(),
  ]);
  return hardware && registrata;
}

export async function sblocca(): Promise<boolean> {
  const esito = await LocalAuthentication.authenticateAsync({
    promptMessage: "Sblocca NoloTrack",
    cancelLabel: "Annulla",
    fallbackLabel: "Usa codice",
  });
  return esito.success;
}
