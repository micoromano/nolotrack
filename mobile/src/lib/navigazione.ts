import * as Linking from "expo-linking";
import { Alert, Platform } from "react-native";

export async function apriNavigatore(indirizzo: string) {
  const destinazione = encodeURIComponent(indirizzo);
  const url = Platform.OS === "ios"
    ? `https://maps.apple.com/?daddr=${destinazione}`
    : `https://www.google.com/maps/dir/?api=1&destination=${destinazione}&travelmode=driving`;

  try {
    await Linking.openURL(url);
  } catch {
    Alert.alert("Navigatore non disponibile", "Non è stato possibile aprire l’indirizzo.");
  }
}
