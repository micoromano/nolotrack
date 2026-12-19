import * as Linking from "expo-linking";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { Badge, Bottone, Card, stili as ui } from "@/components/ui";
import { FotoCorsa } from "@/components/foto-corsa";
import { FoglioServizio } from "@/components/foglio-servizio";
import { scaricaCorsa, trovaCorsa } from "@/hooks/use-corse";
import { accodaAzioneServizio, ascoltaCoda, sincronizza } from "@/lib/coda";
import { fdseInCache, leggiKm } from "@/lib/fdse";
import { posizioneAttuale } from "@/lib/posizione";
import { euro, hhmm } from "@/lib/date";
import { LABEL_AZIONE, LABEL_PAGAMENTO, LABEL_STATO, prossimaAzione, statoCorrente } from "@/lib/servizio";
import { COLORE_STATO, colori, spazi } from "@/theme";
import type { Corsa, TipoPagamento } from "@/types";

const PAGAMENTI: TipoPagamento[] = ["cash", "carta", "uber", "noninc"];

export default function DettaglioCorsa() {
  const { id, data } = useLocalSearchParams<{ id: string; data?: string }>();
  const [corsa, setCorsa] = useState<Corsa | undefined>(() => trovaCorsa(id, data));
  // Km e targa per il foglio FDSE (partenza): compilati nella card del foglio
  const [kmPartenza, setKmPartenza] = useState("");
  const [targa, setTarga] = useState("");
  const [rilevando, setRilevando] = useState(false);

  const dataCorsa = data ?? corsa?.data;

  useEffect(() => {
    if (!corsa) scaricaCorsa(id).then((c) => c && setCorsa(c));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(
    () =>
      ascoltaCoda(() => {
        const aggiornata = trovaCorsa(id, dataCorsa);
        if (aggiornata) setCorsa(aggiornata);
      }),
    [id, dataCorsa]
  );

  if (!corsa) {
    return (
      <View style={stili.vuoto}>
        <Text style={ui.secondario}>Caricamento servizio…</Text>
      </View>
    );
  }

  const stato = statoCorrente(corsa.stato_servizio);
  const azione = prossimaAzione(stato);

  async function esegui(tipoPagamento?: TipoPagamento) {
    if (!azione || !corsa) return;
    // Inizio / fine corsa: luogo acquisito in automatico per il foglio di servizio
    let fdse = {};
    if (azione === "inizio" || azione === "fine_corsa") {
      setRilevando(true);
      const posizione = await posizioneAttuale();
      setRilevando(false);
      const foglio = fdseInCache(corsa.id)?.foglio;
      const servePartenza = azione === "inizio" && (!foglio || foglio.stato === "bozza");
      fdse = {
        posizione,
        km: servePartenza ? leggiKm(kmPartenza) : null,
        targa: servePartenza && targa.trim() ? targa.trim() : null,
      };
    }
    accodaAzioneServizio(corsa, azione, tipoPagamento, fdse);
    // Aggiornamento ottimistico immediato, poi invio in background
    setCorsa(trovaCorsa(corsa.id, corsa.data) ?? corsa);
    sincronizza().catch(() => {});
  }

  function conferma() {
    if (!azione) return;
    Alert.alert(LABEL_AZIONE[azione], `Confermi "${LABEL_AZIONE[azione].toLowerCase()}"?`, [
      { text: "Annulla", style: "cancel" },
      { text: "Conferma", onPress: () => esegui() },
    ]);
  }

  const destinazioneNavigatore = stato === "da_iniziare" ? corsa.origine : corsa.destinazione;

  return (
    <ScrollView contentContainerStyle={{ padding: spazi.l, gap: spazi.l, paddingBottom: 48 }}>
      <Card style={{ gap: spazi.m, borderLeftColor: colori.primario, borderLeftWidth: 3 }}>
        <View style={stili.riga}>
          <Text style={stili.ora}>{hhmm(corsa.ora_partenza)}</Text>
          <Badge testo={LABEL_STATO[stato]} colore={COLORE_STATO[stato]} />
        </View>
        <Tappa etichetta="Partenza" valore={corsa.origine} />
        <Tappa etichetta="Arrivo" valore={corsa.destinazione} />
        <Bottone
          variante="secondario"
          titolo={`Naviga verso ${stato === "da_iniziare" ? "partenza" : "arrivo"}`}
          onPress={() => apriNavigatore(destinazioneNavigatore)}
        />
      </Card>

      <FoglioServizio
        corsa={corsa}
        statoServizio={stato}
        km={kmPartenza}
        onKm={setKmPartenza}
        targa={targa}
        onTarga={setTarga}
      />

      {azione && azione !== "pagamento" && (
        <Bottone
          titolo={rilevando ? "Rilevo la posizione…" : LABEL_AZIONE[azione]}
          caricamento={rilevando}
          onPress={conferma}
        />
      )}

      {azione === "pagamento" && (
        <Card style={{ gap: spazi.m }}>
          <Text style={ui.testo}>Come è stato pagato il servizio?</Text>
          <View style={stili.griglia}>
            {PAGAMENTI.map((p) => (
              <Bottone
                key={p}
                titolo={LABEL_PAGAMENTO[p]}
                variante={p === "noninc" ? "pericolo" : "secondario"}
                onPress={() => esegui(p)}
                style={stili.cella}
              />
            ))}
          </View>
        </Card>
      )}

      {stato === "completato" && (
        <Text style={[ui.secondario, { textAlign: "center" }]}>Servizio completato ✅</Text>
      )}

      <FotoCorsa corsa={corsa} />

      <Card style={{ gap: spazi.s }}>
        <Dato etichetta="Cliente" valore={corsa.cliente_nome} />
        <Dato etichetta="Passeggeri" valore={corsa.n_pax ? String(corsa.n_pax) : null} />
        <Dato etichetta="Agenzia" valore={[corsa.agenzia, corsa.rif_agenzia].filter(Boolean).join(" · ") || null} />
        <Dato etichetta="Tipo servizio" valore={corsa.tipo_servizio} />
        <Dato etichetta="Importo" valore={corsa.importo > 0 ? euro(corsa.importo) : null} />
        <Dato
          etichetta="Pagamento"
          valore={stato === "pagato" || stato === "completato" ? LABEL_PAGAMENTO[corsa.tipo_pagamento] : null}
        />
        <Dato etichetta="Note" valore={corsa.note} />
        {corsa.cliente_tel && (
          <View style={[stili.griglia, { marginTop: spazi.s }]}>
            <Bottone
              variante="secondario"
              titolo="Chiama"
              onPress={() => Linking.openURL(`tel:${corsa.cliente_tel}`)}
              style={stili.cella}
            />
            <Bottone
              variante="secondario"
              titolo="WhatsApp"
              onPress={() => Linking.openURL(`https://wa.me/${corsa.cliente_tel!.replace(/[^\d]/g, "")}`)}
              style={stili.cella}
            />
          </View>
        )}
      </Card>
    </ScrollView>
  );
}

function apriNavigatore(indirizzo: string) {
  const q = encodeURIComponent(indirizzo);
  const url =
    Platform.OS === "ios"
      ? `https://maps.apple.com/?daddr=${q}`
      : `https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=driving`;
  Linking.openURL(url);
}

function Tappa({ etichetta, valore }: { etichetta: string; valore: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={ui.secondario}>{etichetta}</Text>
      <Text style={[ui.testo, { fontSize: 17 }]}>{valore}</Text>
    </View>
  );
}

function Dato({ etichetta, valore }: { etichetta: string; valore: string | null | undefined }) {
  if (!valore) return null;
  return (
    <View style={stili.riga}>
      <Text style={ui.secondario}>{etichetta}</Text>
      <Text style={[ui.testo, { flexShrink: 1, textAlign: "right" }]}>{valore}</Text>
    </View>
  );
}

const stili = StyleSheet.create({
  vuoto: { flex: 1, alignItems: "center", justifyContent: "center" },
  riga: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spazi.m },
  ora: { color: colori.testo, fontSize: 28, fontWeight: "700", fontVariant: ["tabular-nums"] },
  griglia: { flexDirection: "row", flexWrap: "wrap", gap: spazi.s },
  cella: { flexGrow: 1, flexBasis: "45%" },
});
