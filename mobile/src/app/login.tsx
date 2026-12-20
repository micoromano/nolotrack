import { useState } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Bottone, Campo, Card } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { colori, spazi } from "@/theme";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [caricamento, setCaricamento] = useState(false);
  const [errore, setErrore] = useState<string | null>(null);

  async function accedi() {
    setErrore(null);
    setCaricamento(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setCaricamento(false);
    if (error) setErrore(error.message === "Invalid login credentials" ? "Email o password errati" : error.message);
    // In caso di successo onAuthStateChange aggiorna la sessione e la navigazione protetta porta ai servizi
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colori.sfondo }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={stili.contenitore}>
        <View style={{ gap: spazi.s, marginBottom: spazi.xl }}>
          <Text style={stili.brand}>NoloTrack</Text>
          <Text style={stili.titolo}>Accedi a NoloTrack</Text>
          <Text style={stili.sottotitolo}>App autista NCC</Text>
        </View>
        <Card evidenza style={{ gap: spazi.l }}>
          <Campo
            etichetta="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="username"
          />
          <Campo
            etichetta="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="password"
            textContentType="password"
            onSubmitEditing={accedi}
          />
          {errore && <Text style={{ color: colori.rosso }}>{errore}</Text>}
          <Bottone titolo="Accedi" onPress={accedi} caricamento={caricamento} disabilitato={!email || !password} />
        </Card>
        <Text style={stili.nota}>Usa le stesse credenziali di nolotrack.it</Text>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const stili = StyleSheet.create({
  contenitore: { flex: 1, justifyContent: "center", padding: spazi.xl },
  brand: { alignSelf: "flex-start", color: colori.testoSuPrimario, backgroundColor: colori.primario, borderRadius: 10, paddingHorizontal: spazi.s, paddingVertical: spazi.xs, fontSize: 16, fontWeight: "800" },
  titolo: { color: colori.testo, fontSize: 29, fontWeight: "700" },
  sottotitolo: { color: colori.testoSecondario, fontSize: 15 },
  nota: { color: colori.testoSecondario, fontSize: 13, textAlign: "center", marginTop: spazi.l },
});
