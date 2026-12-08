import { Capacitor } from "@capacitor/core";

/**
 * True solo dentro il guscio Capacitor (Android/iOS). Nel browser e lato server
 * ritorna false, così i componenti possono chiamarla senza guardie aggiuntive.
 */
export function isNativo(): boolean {
  if (typeof window === "undefined") return false;
  return Capacitor.isNativePlatform();
}

export function piattaforma(): "ios" | "android" | "web" {
  if (typeof window === "undefined") return "web";
  return Capacitor.getPlatform() as "ios" | "android" | "web";
}
