/**
 * Invio push all'app autista Expo tramite il servizio Expo Push
 * (inoltra a FCM/APNs con le credenziali caricate su EAS).
 * Opzionale: EXPO_ACCESS_TOKEN se in EAS è attivo "enhanced push security".
 */

export interface MessaggioExpo {
  title: string;
  body: string;
  /** Apre direttamente il dettaglio servizio nell'app */
  corsaId?: string;
  url?: string;
}

interface TicketExpo {
  status: "ok" | "error";
  message?: string;
  details?: { error?: string };
}

/** Ritorna i token da rimuovere perché non più registrati. */
export async function inviaExpo(tokens: string[], msg: MessaggioExpo): Promise<{ inviati: number; scaduti: string[] }> {
  if (!tokens.length) return { inviati: 0, scaduti: [] };

  const messaggi = tokens.map((to) => ({
    to,
    title: msg.title,
    body: msg.body,
    sound: "default",
    channelId: "servizi",
    data: { ...(msg.corsaId ? { corsaId: msg.corsaId } : {}), ...(msg.url ? { url: msg.url } : {}) },
  }));

  const scaduti: string[] = [];
  let inviati = 0;
  // Expo accetta max 100 messaggi per richiesta
  for (let i = 0; i < messaggi.length; i += 100) {
    const lotto = messaggi.slice(i, i + 100);
    try {
      const res = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          ...(process.env.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` } : {}),
        },
        body: JSON.stringify(lotto),
      });
      if (!res.ok) continue;
      const { data } = (await res.json()) as { data: TicketExpo[] };
      data.forEach((t, j) => {
        if (t.status === "ok") inviati++;
        else if (t.details?.error === "DeviceNotRegistered") scaduti.push(lotto[j].to);
      });
    } catch {
      // rete: le notifiche non sono critiche
    }
  }
  return { inviati, scaduti };
}
