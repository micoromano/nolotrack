import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { colori, raggio, spazi } from "@/theme";

export function Card({ children, style, evidenza = false }: { children: ReactNode; style?: ViewStyle; evidenza?: boolean }) {
  return <View style={[stili.card, evidenza && stili.cardEvidenza, style]}>{children}</View>;
}

type VarianteBottone = "primario" | "secondario" | "pericolo";

export function Bottone({
  titolo,
  onPress,
  variante = "primario",
  disabilitato,
  caricamento,
  style,
}: {
  titolo: string;
  onPress: () => void;
  variante?: VarianteBottone;
  disabilitato?: boolean;
  caricamento?: boolean;
  style?: ViewStyle;
}) {
  const sfondo =
    variante === "primario" ? colori.primario : variante === "pericolo" ? "rgba(248,113,113,0.15)" : colori.cardAlta;
  const testo = variante === "primario" ? colori.testoSuPrimario : variante === "pericolo" ? colori.rosso : colori.testo;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy: !!caricamento, disabled: !!(disabilitato || caricamento) }}
      onPress={onPress}
      disabled={disabilitato || caricamento}
      style={({ pressed }) => [
        stili.bottone,
        {
          backgroundColor: sfondo,
          borderColor: variante === "secondario" ? colori.bordo : "transparent",
          opacity: disabilitato ? 0.5 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {caricamento ? <ActivityIndicator color={testo} /> : <Text style={[stili.testoBottone, { color: testo }]}>{titolo}</Text>}
    </Pressable>
  );
}

export function Badge({ testo, colore }: { testo: string; colore: string }) {
  return (
    <View style={[stili.badge, { backgroundColor: colore + "26" }]}>
      <Text style={[stili.testoBadge, { color: colore }]}>{testo}</Text>
    </View>
  );
}

export function Campo({ etichetta, ...props }: TextInputProps & { etichetta: string }) {
  return (
    <View style={{ gap: spazi.xs }}>
      <Text style={stili.etichetta}>{etichetta}</Text>
      <TextInput accessibilityLabel={etichetta} placeholderTextColor={colori.testoSecondario} style={stili.input} {...props} />
    </View>
  );
}

export function Banner({ testo, colore }: { testo: string; colore: string }) {
  return (
    <View style={[stili.banner, { backgroundColor: colore }]}>
      <Text style={stili.testoBanner}>{testo}</Text>
    </View>
  );
}

export const stili = StyleSheet.create({
  card: {
    backgroundColor: colori.card,
    borderColor: colori.bordo,
    borderWidth: 1,
    borderRadius: raggio.m,
    padding: spazi.l,
  },
  cardEvidenza: { backgroundColor: colori.evidenza, borderColor: colori.bordoEvidenza },
  contenutoSchermata: { padding: spazi.l, gap: spazi.l, paddingBottom: 48 },
  bottone: {
    minHeight: 52,
    borderWidth: 1,
    borderRadius: raggio.s,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spazi.l,
  },
  testoBottone: { fontSize: 16, fontWeight: "700" },
  badge: { paddingHorizontal: spazi.s, paddingVertical: 3, borderRadius: 999, alignSelf: "flex-start" },
  testoBadge: { fontSize: 12, fontWeight: "600" },
  etichetta: { color: colori.testoSecondario, fontSize: 13, fontWeight: "600" },
  input: {
    minHeight: 48,
    backgroundColor: colori.campo,
    borderColor: colori.bordo,
    borderWidth: 1,
    borderRadius: raggio.s,
    paddingHorizontal: spazi.m,
    paddingVertical: 12,
    color: colori.testo,
    fontSize: 16,
  },
  banner: { paddingVertical: 6, paddingHorizontal: spazi.l, alignItems: "center" },
  testoBanner: { color: "#000", fontSize: 13, fontWeight: "600" },
  titoloSezione: { color: colori.testo, fontSize: 16, fontWeight: "700" },
  titolo: { color: colori.testo, fontSize: 22, fontWeight: "700" },
  testo: { color: colori.testo, fontSize: 15 },
  secondario: { color: colori.testoSecondario, fontSize: 13 },
});
