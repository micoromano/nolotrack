import Constants from "expo-constants";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, ScrollView, Switch, Text, View } from "react-native";
import { Bottone, Card, stili as ui } from "@/components/ui";
import { useSessione } from "@/context/sessione";
import { useRete } from "@/hooks/use-rete";
import { biometriaAttiva, biometriaDisponibile, impostaBiometria, sblocca } from "@/lib/biometria";
import { deregistraPush } from "@/lib/push";
import { leggiCoda, leggiErrori, pulisciErrori, sincronizza } from "@/lib/coda";
import { supabase } from "@/lib/supabase";
import { colori, spazi } from "@/theme";

export default function Impostazioni() {
  const { sessione } = useSessione();
  const { online, pendenti, errori } = useRete();
  const [bio, setBio] = useState(biometriaAttiva());
  const [bioDisponibile, setBioDisponibile] = useState(false);
  const [sincronizzando, setSincronizzando] = useState(false);

  useEffect(() => {
    biometriaDisponibile().then(setBioDisponibile);
  }, []);

  async function cambiaBiometria(valore: boolean) {
    // Chiede conferma biometrica anche per attivarla: evita di attivarla per sbaglio
    if (!(await sblocca())) return;
    impostaBiometria(valore);
    setBio(valore);
  }

  async function sincronizzaOra() {
    setSincronizzando(true);
    const n = await sincronizza().catch(() => 0);
    setSincronizzando(false);
    if (leggiCoda().length > 0) Alert.alert("Sincronizzazione", "Alcune modifiche sono ancora in attesa di rete.");
    else if (n > 0) Alert.alert("Sincronizzazione", `${n} modifiche inviate.`);
  }

  function esci() {
    const avviso =
      pendenti > 0
        ? `Hai ${pendenti} modifiche non ancora inviate: verranno perse se esci ora.`
        : "Vuoi uscire dall'account?";
    Alert.alert("Esci", avviso, [
      { text: "Annulla", style: "cancel" },
      { text: "Esci", style: "destructive", onPress: async () => {
          await deregistraPush();
          await supabase.auth.signOut();
        },
      },
    ]);
  }

  return (
    <ScrollView contentContainerStyle={ui.contenutoSchermata}>
      <Card evidenza style={{ gap: spazi.xs }}>
        <Text style={ui.titoloSezione}>Account</Text>
        <Text style={ui.testo}>{sessione?.user.email}</Text>
      </Card>

      <Card style={{ gap: spazi.m }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={ui.titoloSezione}>Sblocco con Face ID / impronta</Text>
            <Text style={ui.secondario}>
              {bioDisponibile ? "Richiesto all'apertura e dopo 2 minuti in background" : "Non configurato sul dispositivo"}
            </Text>
          </View>
          <Switch
            value={bio}
            onValueChange={cambiaBiometria}
            disabled={!bioDisponibile}
            trackColor={{ true: colori.primario, false: colori.bordo }}
          />
        </View>
      </Card>

      <Card style={{ gap: spazi.m }}>
        <Text style={ui.titoloSezione}>Sincronizzazione</Text>
        <Text style={ui.secondario}>
          {online ? "Online" : "Offline"} · {pendenti} modifiche in attesa
        </Text>
        <Bottone variante="secondario" titolo="Sincronizza ora" onPress={sincronizzaOra} caricamento={sincronizzando} />
        {errori > 0 && (
          <View style={{ gap: spazi.s }}>
            <Text style={[ui.secondario, { color: colori.rosso }]}>Modifiche rifiutate dal server:</Text>
            {leggiErrori().map((e) => (
              <Text key={e.id} style={ui.secondario}>
                • {e.descrizione}: {e.messaggio}
              </Text>
            ))}
            <Bottone variante="secondario" titolo="Nascondi errori" onPress={pulisciErrori} />
          </View>
        )}
      </Card>

      <Card style={{ gap: spazi.m }}>
        <Text style={ui.titoloSezione}>Gestione account</Text>
        <Bottone variante="secondario" titolo="Esci" onPress={esci} />
        <Bottone variante="pericolo" titolo="Elimina account" onPress={() => router.push("/elimina-account")} />
      </Card>
      <Text style={[ui.secondario, { textAlign: "center" }]}>
        NoloTrack Autista v{Constants.expoConfig?.version ?? "?"}
      </Text>
    </ScrollView>
  );
}
