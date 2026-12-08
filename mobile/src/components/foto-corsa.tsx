import { useCallback, useEffect, useState } from "react";
import { Alert, Image, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { Bottone, Card, stili as ui } from "@/components/ui";
import { aggiungiFotoCorsa, caricaAllegati, type StatoAllegati } from "@/lib/allegati";
import { allegatiInCoda, ascoltaCoda } from "@/lib/coda";
import { colori, raggio, spazi } from "@/theme";
import type { Corsa } from "@/types";

/** Foto della corsa (check-in/out, danni, ricevute) su Cloudflare R2, con coda offline. */
export function FotoCorsa({ corsa }: { corsa: Corsa }) {
  const [stato, setStato] = useState<StatoAllegati | null>(null);
  const [inCoda, setInCoda] = useState(() => allegatiInCoda(corsa.id));
  const [offline, setOffline] = useState(false);

  const caricaRemoto = useCallback(() => {
    caricaAllegati(corsa.id)
      .then((s) => {
        setStato(s);
        setOffline(false);
      })
      .catch(() => setOffline(true));
  }, [corsa.id]);

  const aggiorna = useCallback(() => {
    setInCoda(allegatiInCoda(corsa.id));
    caricaRemoto();
  }, [corsa.id, caricaRemoto]);

  useEffect(() => {
    caricaRemoto();
    return ascoltaCoda(aggiorna);
  }, [caricaRemoto, aggiorna]);

  async function aggiungi(sorgente: "camera" | "galleria") {
    const errore = await aggiungiFotoCorsa(corsa, sorgente);
    if (errore) Alert.alert("Foto", errore);
    aggiorna();
  }

  const nonConfigurato = stato && (!stato.configurato || !stato.disponibile);

  return (
    <Card style={{ gap: spazi.m }}>
      <Text style={ui.testo}>Foto</Text>

      {nonConfigurato ? (
        <Text style={[ui.secondario, { color: colori.ambra }]}>
          Archivio foto non ancora attivo sul server: le foto restano sul telefono e partono appena è configurato.
        </Text>
      ) : null}
      {offline && <Text style={ui.secondario}>Offline: le nuove foto verranno inviate al ritorno della rete.</Text>}

      {(stato?.allegati.length ?? 0) + inCoda.length > 0 && (
        <View style={stili.griglia}>
          {stato?.allegati.map((a) => (
            <Pressable key={a.id} onPress={() => a.url && Linking.openURL(a.url)} style={stili.cella}>
              {a.url && a.content_type.startsWith("image/") ? (
                <Image source={{ uri: a.url }} style={stili.foto} />
              ) : (
                <View style={[stili.foto, stili.segnaposto]}>
                  <Text style={ui.secondario}>{a.content_type.split("/")[1]?.toUpperCase()}</Text>
                </View>
              )}
            </Pressable>
          ))}
          {inCoda.map((f) => (
            <View key={f.id} style={stili.cella}>
              <Image source={{ uri: f.uri }} style={[stili.foto, { opacity: 0.5 }]} />
              <Text style={[ui.secondario, stili.etichetta]}>In attesa</Text>
            </View>
          ))}
        </View>
      )}

      <View style={{ flexDirection: "row", gap: spazi.s }}>
        <Bottone variante="secondario" titolo="Scatta foto" onPress={() => aggiungi("camera")} style={{ flex: 1 }} />
        <Bottone variante="secondario" titolo="Galleria" onPress={() => aggiungi("galleria")} style={{ flex: 1 }} />
      </View>
    </Card>
  );
}

const stili = StyleSheet.create({
  griglia: { flexDirection: "row", flexWrap: "wrap", gap: spazi.s },
  cella: { width: "31%" },
  foto: { width: "100%", aspectRatio: 1, borderRadius: raggio.s, backgroundColor: colori.cardAlta },
  segnaposto: { alignItems: "center", justifyContent: "center" },
  etichetta: { position: "absolute", bottom: 4, left: 6, fontSize: 11 },
});
