import { randomUUID } from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import type { Allegato, Corsa } from "@/types";
import { leggiApi } from "./api";
import { accodaAllegato, sincronizza } from "./coda";

const MAX_BYTE = 10 * 1024 * 1024;

export interface StatoAllegati {
  configurato: boolean;
  disponibile: boolean;
  allegati: Allegato[];
}

export function caricaAllegati(corsaId: string): Promise<StatoAllegati> {
  return leggiApi<StatoAllegati>(`/api/allegati?entita=corsa&entitaId=${corsaId}`);
}

/**
 * Scatta (o sceglie) una foto per la corsa — check-in/out veicolo, danni,
 * ricevute — e la mette nella coda offline: parte subito se c'è rete,
 * altrimenti al ritorno della connessione.
 * Ritorna un messaggio d'errore per l'utente, o null.
 */
export async function aggiungiFotoCorsa(corsa: Pick<Corsa, "id" | "data">, sorgente: "camera" | "galleria"): Promise<string | null> {
  const permesso =
    sorgente === "camera"
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permesso.granted) return "Permesso negato: abilitalo dalle impostazioni del telefono";

  const opzioni: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], quality: 0.6, exif: false };
  const esito = sorgente === "camera" ? await ImagePicker.launchCameraAsync(opzioni) : await ImagePicker.launchImageLibraryAsync(opzioni);
  if (esito.canceled || !esito.assets?.[0]) return null;
  const asset = esito.assets[0];

  const contentType = (asset.mimeType ?? "image/jpeg").toLowerCase();
  if (!["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"].includes(contentType)) {
    return "Formato non supportato";
  }

  // Copia nella cartella documenti: la cache del picker può essere svuotata dal sistema
  const cartella = new Directory(Paths.document, "allegati");
  if (!cartella.exists) cartella.create({ intermediates: true, idempotent: true });
  const ext = contentType.split("/")[1].replace("jpeg", "jpg");
  const destinazione = new File(cartella, `${randomUUID()}.${ext}`);
  await new File(asset.uri).copy(destinazione);

  const dimensione = destinazione.size ?? asset.fileSize ?? 0;
  if (dimensione > MAX_BYTE) {
    destinazione.delete();
    return "Foto troppo grande (max 10 MB)";
  }

  accodaAllegato(corsa, {
    uri: destinazione.uri,
    nomeFile: asset.fileName ?? `foto-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.${ext}`,
    contentType,
    dimensione,
  });
  sincronizza().catch(() => {});
  return null;
}
