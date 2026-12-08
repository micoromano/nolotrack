import { useCallback, useEffect, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { Badge, Bottone, Campo, Card, stili as ui } from "@/components/ui";
import { ascoltaCoda, ultimoEsitoFdse } from "@/lib/coda";
import { caricaFdse, fdseInCache, LABEL_STATO_FDSE, leggiKm, registraFdse } from "@/lib/fdse";
import { posizioneAttuale } from "@/lib/posizione";
import { colori, spazi } from "@/theme";
import type { Corsa, EsitoFdse, StatoFdse, StatoFdseCorsa, StatoServizio } from "@/types";

const COLORE_FDSE: Record<StatoFdse, string> = {
  bozza: colori.testoSecondario,
  partito: colori.azzurro,
  in_servizio: colori.ambra,
  rientro: colori.viola,
  chiuso: colori.verde,
  annullato: colori.rosso,
};

function ora(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" });
}

function avviso(e: EsitoFdse | null): string | null {
  if (!e) return null;
  if (e.stato === "ritardo" || e.stato === "errore" || e.stato === "dati_mancanti") return e.messaggio;
  if (e.stato === "posizione_mancante") return "Posizione GPS non disponibile: completa il foglio dal web o usa il cartaceo.";
  if (e.stato === "serve_partenza") return "Partenza non registrata: inserisci i km e premi \"Registra partenza\".";
  return null;
}

/**
 * Stato del foglio di servizio elettronico (FDSE) della corsa.
 * Partenza e arrivo (con km) si registrano qui, online; inizio e fine
 * servizio arrivano in automatico con i bottoni "Inizio corsa" / "Fine corsa".
 */
export function FoglioServizio({
  corsa,
  statoServizio,
  km,
  onKm,
  targa,
  onTarga,
}: {
  corsa: Corsa;
  statoServizio: StatoServizio;
  km: string;
  onKm: (v: string) => void;
  targa: string;
  onTarga: (v: string) => void;
}) {
  const [stato, setStato] = useState<StatoFdseCorsa | null>(() => fdseInCache(corsa.id));
  const [esito, setEsito] = useState<EsitoFdse | null>(() => ultimoEsitoFdse(corsa.id));
  const [invio, setInvio] = useState(false);

  const caricaRemoto = useCallback(() => {
    caricaFdse(corsa.id)
      .then((s) => {
        setStato(s);
        if (s.targaSuggerita && !targa) onTarga(s.targaSuggerita);
      })
      .catch(() => {}); // offline: resta lo stato in cache
  }, [corsa.id, targa, onTarga]);

  const aggiorna = useCallback(() => {
    setEsito(ultimoEsitoFdse(corsa.id));
    caricaRemoto();
  }, [corsa.id, caricaRemoto]);

  useEffect(() => {
    caricaRemoto();
    return ascoltaCoda(aggiorna);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [corsa.id]);

  if (!stato || !stato.disponibile) return null; // modulo FDSE non attivo sul server

  if (!stato.vettore) {
    return (
      <Card>
        <Text style={ui.secondario}>Foglio di servizio: configura i dati del vettore NCC dalla web app.</Text>
      </Card>
    );
  }

  const f = stato.foglio;
  const servePartenza = !f || f.stato === "bozza";
  const inRientro = f?.stato === "rientro";

  async function registra(azione: "partenza" | "arrivo") {
    const valore = leggiKm(km);
    if (valore == null) return Alert.alert("Foglio di servizio", "Inserisci i km del contachilometri.");
    setInvio(true);
    try {
      const posizione = await posizioneAttuale();
      if (!posizione) {
        Alert.alert("Foglio di servizio", "Posizione GPS non disponibile. Attiva la localizzazione e riprova.");
        return;
      }
      await registraFdse(corsa.id, azione, { posizione, km: valore, targa: targa.trim() || null });
      onKm("");
      aggiorna();
    } catch (e) {
      Alert.alert("Foglio di servizio", e instanceof Error ? e.message : "Registrazione non riuscita");
    } finally {
      setInvio(false);
    }
  }

  const messaggio = avviso(esito);

  return (
    <Card style={{ gap: spazi.m }}>
      <View style={stili.riga}>
        <Text style={ui.testo}>Foglio di servizio</Text>
        {f ? <Badge testo={LABEL_STATO_FDSE[f.stato]} colore={COLORE_FDSE[f.stato]} /> : <Badge testo="Da generare" colore={colori.testoSecondario} />}
      </View>
      {f?.codice ? <Text style={[ui.secondario, { fontFamily: "Menlo" }]}>{f.codice}</Text> : null}

      {f && (
        <View style={{ gap: 2 }}>
          {[
            ["Partenza", ora(f.partenza_at)],
            ["Inizio servizio", ora(f.inizio_at)],
            ["Fine servizio", ora(f.fine_at)],
            ["Arrivo", ora(f.arrivo_at)],
          ].map(([etichetta, valore]) => (
            <View key={etichetta} style={stili.riga}>
              <Text style={ui.secondario}>{etichetta}</Text>
              <Text style={ui.testo}>{valore ?? "—"}</Text>
            </View>
          ))}
        </View>
      )}

      {servePartenza && statoServizio === "da_iniziare" && (
        <>
          <Text style={ui.secondario}>
            Alla partenza dalla rimessa registra i km. Se parti ora per il prelievo, inseriscili e premi direttamente Inizio corsa.
          </Text>
          <Campo etichetta="Km contachilometri" keyboardType="number-pad" value={km} onChangeText={onKm} placeholder="es. 123456" />
          <Campo etichetta="Targa" autoCapitalize="characters" value={targa} onChangeText={onTarga} placeholder="AB123CD" />
          <Bottone variante="secondario" titolo="Registra partenza" caricamento={invio} onPress={() => registra("partenza")} />
        </>
      )}

      {inRientro && (
        <>
          <Text style={ui.secondario}>Ultimo servizio prima del rientro? Registra l&apos;arrivo in rimessa con i km.</Text>
          <Campo etichetta="Km contachilometri" keyboardType="number-pad" value={km} onChangeText={onKm} placeholder="es. 123500" />
          <Bottone variante="secondario" titolo="Arrivo in rimessa" caricamento={invio} onPress={() => registra("arrivo")} />
        </>
      )}

      {messaggio && <Text style={[ui.secondario, { color: colori.ambra }]}>{messaggio}</Text>}
    </Card>
  );
}

const stili = StyleSheet.create({
  riga: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spazi.m },
});
