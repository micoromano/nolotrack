import * as Linking from "expo-linking";
import { useEffect, useState } from "react";
import { Alert, ScrollView, Text } from "react-native";
import { Bottone, Campo, Card, stili as ui } from "@/components/ui";
import { chiamaApi, leggiApi } from "@/lib/api";
import { deregistraPush } from "@/lib/push";
import { supabase } from "@/lib/supabase";
import { colori, spazi } from "@/theme";

// Stesso testo di lib/cancellazione.ts (web)
const TESTO_CONFERMA = "ELIMINA";
const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? "").replace(/\/$/, "");

interface Stato {
  disponibile: boolean;
  richiesta: { id: string; richiesta_at: string; scadenza: string } | null;
}

const giorno = (iso: string) => new Date(iso).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });

export default function EliminaAccount() {
  const [stato, setStato] = useState<Stato | null>(null);
  const [conferma, setConferma] = useState("");
  const [motivo, setMotivo] = useState("");
  const [invio, setInvio] = useState(false);

  useEffect(() => {
    leggiApi<Stato>("/api/account/cancellazione")
      .then(setStato)
      .catch(() => setStato({ disponibile: false, richiesta: null }));
  }, []);

  async function richiedi() {
    setInvio(true);
    try {
      await chiamaApi("/api/account/cancellazione", { conferma, motivo });
      await deregistraPush();
      Alert.alert(
        "Richiesta inviata",
        "L'account verrà cancellato entro 30 giorni. Puoi annullare la richiesta accedendo di nuovo."
      );
      await supabase.auth.signOut();
    } catch (e) {
      Alert.alert("Cancellazione non riuscita", (e as Error).message);
    } finally {
      setInvio(false);
    }
  }

  async function annulla() {
    setInvio(true);
    try {
      await chiamaApi("/api/account/cancellazione", {}, "DELETE");
      setStato((s) => (s ? { ...s, richiesta: null } : s));
    } catch (e) {
      Alert.alert("Errore", (e as Error).message);
    } finally {
      setInvio(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={ui.contenutoSchermata} keyboardShouldPersistTaps="handled">
      <Card evidenza style={{ gap: spazi.m }}>
        <Text style={ui.titoloSezione}>Dati e tempi di cancellazione</Text>
        <Text style={ui.testo}>
          La cancellazione viene eseguita entro 30 giorni. Vengono eliminati accesso, corse, turni, spese, rifornimenti,
          foto e documenti allegati e i collegamenti a WhatsApp e Telegram.
        </Text>
        <Text style={ui.secondario}>
          I fogli di servizio elettronici NCC già compilati vanno conservati per legge: restano con targa e nomi sostituiti
          da pseudonimi, e il profilo viene anonimizzato.
        </Text>
        <Text style={[ui.secondario, { color: colori.primarioChiaro }]} onPress={() => Linking.openURL(`${API_URL}/eliminazione-account`)}>
          Dettagli su nolotrack.it/eliminazione-account
        </Text>
      </Card>

      {stato === null && <Text style={ui.secondario}>Caricamento…</Text>}

      {stato && !stato.disponibile && (
        <Text style={[ui.secondario, { color: colori.ambra }]}>
          Funzione non disponibile in questo momento: scrivici via email per cancellare l&apos;account.
        </Text>
      )}

      {stato?.disponibile && stato.richiesta && (
        <Card style={{ gap: spazi.m }}>
          <Text style={ui.testo}>
            Hai chiesto la cancellazione il {giorno(stato.richiesta.richiesta_at)}. Verrà eseguita entro il{" "}
            {giorno(stato.richiesta.scadenza)}.
          </Text>
          <Bottone variante="secondario" titolo="Annulla la richiesta" onPress={annulla} caricamento={invio} />
        </Card>
      )}

      {stato?.disponibile && !stato.richiesta && (
        <Card style={{ gap: spazi.m }}>
          <Campo etichetta="Motivo (facoltativo)" value={motivo} onChangeText={setMotivo} maxLength={1000} />
          <Campo
            etichetta={`Per confermare scrivi ${TESTO_CONFERMA}`}
            value={conferma}
            onChangeText={setConferma}
            autoCapitalize="characters"
            autoCorrect={false}
          />
          <Bottone
            variante="pericolo"
            titolo="Chiedi la cancellazione dell'account"
            onPress={richiedi}
            caricamento={invio}
            disabilitato={conferma.trim().toUpperCase() !== TESTO_CONFERMA}
          />
        </Card>
      )}
    </ScrollView>
  );
}
