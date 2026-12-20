import * as Notifications from "expo-notifications";
import { router, SplashScreen, Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Bottone } from "@/components/ui";
import { SessioneProvider, useSessione } from "@/context/sessione";
import { biometriaAttiva, BLOCCO_DOPO_MS, sblocca } from "@/lib/biometria";
import { sincronizza } from "@/lib/coda";
import { destinazioneNotifica, registraPush } from "@/lib/push";
import { colori, spazi } from "@/theme";

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessioneProvider>
        <StatusBar style="light" />
        <Navigazione />
      </SessioneProvider>
    </SafeAreaProvider>
  );
}

function Navigazione() {
  const { sessione, caricamento } = useSessione();
  const loggato = !!sessione;
  const [bloccata, setBloccata] = useState(() => biometriaAttiva());
  const inBackgroundDa = useRef<number | null>(null);

  useEffect(() => {
    if (!caricamento) SplashScreen.hideAsync().catch(() => {});
  }, [caricamento]);

  // Dopo il login: registra push e svuota la coda offline
  useEffect(() => {
    if (!loggato) return;
    registraPush().catch(() => {});
    sincronizza().catch(() => {});
  }, [loggato]);

  // Tap su una notifica → apre la corsa
  useEffect(() => {
    const ultima = Notifications.getLastNotificationResponse();
    if (ultima) router.push(destinazioneNotifica(ultima.notification.request.content.data) as never);
    const sub = Notifications.addNotificationResponseReceivedListener((r) =>
      router.push(destinazioneNotifica(r.notification.request.content.data) as never)
    );
    return () => sub.remove();
  }, []);

  // Blocco biometrico al ritorno dal background
  useEffect(() => {
    const sub = AppState.addEventListener("change", (stato) => {
      if (stato === "background") inBackgroundDa.current = Date.now();
      if (stato === "active") {
        const da = inBackgroundDa.current;
        inBackgroundDa.current = null;
        if (da && biometriaAttiva() && Date.now() - da > BLOCCO_DOPO_MS) setBloccata(true);
        sincronizza().catch(() => {});
      }
    });
    return () => sub.remove();
  }, []);

  if (caricamento) return <View style={{ flex: 1, backgroundColor: colori.sfondo }} />;

  return (
    <>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colori.barra },
          headerTitleStyle: { fontWeight: "700" },
          headerTintColor: colori.testo,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colori.sfondo },
        }}
      >
        <Stack.Protected guard={loggato}>
          <Stack.Screen name="index" options={{ title: "Servizi" }} />
          <Stack.Screen name="corsa/[id]" options={{ title: "Servizio" }} />
          <Stack.Screen name="nuova-corsa" options={{ title: "Nuova corsa", presentation: "modal" }} />
          <Stack.Screen name="impostazioni" options={{ title: "Impostazioni" }} />
          <Stack.Screen name="elimina-account" options={{ title: "Elimina account" }} />
        </Stack.Protected>
        <Stack.Protected guard={!loggato}>
          <Stack.Screen name="login" options={{ headerShown: false }} />
        </Stack.Protected>
      </Stack>
      {loggato && bloccata && <SchermataBlocco onSblocca={() => setBloccata(false)} />}
    </>
  );
}

function SchermataBlocco({ onSblocca }: { onSblocca: () => void }) {
  const prova = async () => {
    if (await sblocca()) onSblocca();
  };
  useEffect(() => {
    prova();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <View style={[StyleSheet.absoluteFill, stili.blocco]}>
      <Text style={stili.titolo}>NoloTrack è bloccata</Text>
      <Bottone titolo="Sblocca" onPress={prova} style={{ alignSelf: "stretch" }} />
    </View>
  );
}

const stili = StyleSheet.create({
  blocco: {
    backgroundColor: colori.sfondo,
    alignItems: "center",
    justifyContent: "center",
    gap: spazi.xl,
    padding: spazi.xl,
  },
  titolo: { color: colori.testo, fontSize: 20, fontWeight: "600" },
});
