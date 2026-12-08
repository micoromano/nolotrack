import * as Location from "expo-location";

export interface Posizione {
  lat: number;
  lng: number;
  accuratezza: number | null;
}

/**
 * Posizione per il foglio di servizio (FDSE): il decreto chiede che i luoghi
 * siano acquisiti in automatico. Fix GPS con timeout breve, poi ultima
 * posizione nota recente. Null se il permesso è negato o il GPS non risponde:
 * il servizio prosegue comunque, il foglio va completato a mano.
 */
export async function posizioneAttuale(timeoutMs = 8000): Promise<Posizione | null> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== "granted") return null;
    const fix = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      new Promise<null>((r) => setTimeout(() => r(null), timeoutMs)),
    ]);
    const pos = fix ?? (await Location.getLastKnownPositionAsync({ maxAge: 2 * 60_000, requiredAccuracy: 200 }));
    if (!pos) return null;
    return { lat: pos.coords.latitude, lng: pos.coords.longitude, accuratezza: pos.coords.accuracy ?? null };
  } catch {
    return null;
  }
}
