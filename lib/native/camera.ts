import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";
import { isNativo } from "./platform";

export interface FotoScattata {
  /** Data URL (`data:image/jpeg;base64,...`), pronto per anteprima o upload. */
  dataUrl: string;
  formato: string;
}

/**
 * Scatta una foto con la fotocamera nativa (o sceglie dalla galleria).
 * Nel browser ritorna null: lì si usa il normale `<input type="file" capture>`.
 *
 * Pensata per check-in/out veicolo (danni), scontrini carburante e spese:
 * l'upload andrà su Cloudflare R2 tramite URL firmati quando il modulo
 * allegati sarà pronto.
 */
export async function scattaFoto(sorgente: "camera" | "galleria" | "chiedi" = "camera"): Promise<FotoScattata | null> {
  if (!isNativo()) return null;
  try {
    const foto = await Camera.getPhoto({
      quality: 70,
      width: 1600,
      correctOrientation: true,
      resultType: CameraResultType.DataUrl,
      source:
        sorgente === "camera" ? CameraSource.Camera : sorgente === "galleria" ? CameraSource.Photos : CameraSource.Prompt,
      promptLabelHeader: "Foto",
      promptLabelPhoto: "Dalla galleria",
      promptLabelPicture: "Scatta foto",
      promptLabelCancel: "Annulla",
    });
    if (!foto.dataUrl) return null;
    return { dataUrl: foto.dataUrl, formato: foto.format };
  } catch {
    // Utente ha annullato o negato il permesso
    return null;
  }
}
