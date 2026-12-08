import NetInfo from "@react-native-community/netinfo";
import { useEffect, useState } from "react";
import { ascoltaCoda, leggiCoda, leggiErrori, sincronizza } from "@/lib/coda";

/** Stato rete + coda offline. Quando la rete torna, sincronizza automaticamente. */
export function useRete() {
  const [online, setOnline] = useState(true);
  const [pendenti, setPendenti] = useState(() => leggiCoda().length);
  const [errori, setErrori] = useState(() => leggiErrori().length);

  useEffect(() => {
    const stopCoda = ascoltaCoda(() => {
      setPendenti(leggiCoda().length);
      setErrori(leggiErrori().length);
    });
    const stopRete = NetInfo.addEventListener((s) => {
      const connesso = !!s.isConnected && s.isInternetReachable !== false;
      setOnline(connesso);
      if (connesso) sincronizza().catch(() => {});
    });
    return () => {
      stopCoda();
      stopRete();
    };
  }, []);

  return { online, pendenti, errori };
}
