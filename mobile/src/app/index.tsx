import { Link, router, Stack } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { Badge, Banner, Card, stili as ui } from "@/components/ui";
import { useCorse } from "@/hooks/use-corse";
import { useRete } from "@/hooks/use-rete";
import { etichettaGiorno, euro, hhmm, isoDataLocale, spostaGiorni } from "@/lib/date";
import { LABEL_STATO, statoCorrente } from "@/lib/servizio";
import { COLORE_STATO, colori, spazi } from "@/theme";
import type { Corsa } from "@/types";

export default function Servizi() {
  const [data, setData] = useState(isoDataLocale());
  const { corse, aggiornamento, errore, ricarica } = useCorse(data);
  const { online, pendenti, errori } = useRete();

  const totale = corse.filter((c) => c.tipo_pagamento !== "noninc").reduce((s, c) => s + (c.importo ?? 0), 0);
  const fatti = corse.filter((c) => statoCorrente(c.stato_servizio) === "completato").length;

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Link href="/impostazioni" asChild>
              <Pressable hitSlop={12}>
                <Text style={{ color: colori.primarioChiaro, fontSize: 15 }}>Impostazioni</Text>
              </Pressable>
            </Link>
          ),
        }}
      />
      {!online && <Banner testo="Offline — le modifiche verranno inviate al ritorno della rete" colore={colori.ambra} />}
      {online && pendenti > 0 && <Banner testo={`Sincronizzazione di ${pendenti} modifiche…`} colore={colori.azzurro} />}
      {errori > 0 && <Banner testo={`${errori} modifiche rifiutate dal server — vedi Impostazioni`} colore={colori.rosso} />}

      <View style={stili.giorno}>
        <Pressable hitSlop={12} onPress={() => setData(spostaGiorni(data, -1))}>
          <Text style={stili.freccia}>‹</Text>
        </Pressable>
        <Pressable onPress={() => setData(isoDataLocale())}>
          <Text style={ui.titolo}>{etichettaGiorno(data)}</Text>
        </Pressable>
        <Pressable hitSlop={12} onPress={() => setData(spostaGiorni(data, 1))}>
          <Text style={stili.freccia}>›</Text>
        </Pressable>
      </View>

      <View style={stili.riepilogo}>
        <Text style={ui.secondario}>
          {corse.length} servizi · {fatti} completati
        </Text>
        <Text style={[ui.secondario, { color: colori.testo }]}>{euro(totale)}</Text>
      </View>
      {errore && <Text style={[ui.secondario, { paddingHorizontal: spazi.l, color: colori.ambra }]}>{errore}</Text>}

      <FlatList
        data={corse}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ padding: spazi.l, gap: spazi.m, paddingBottom: 120 }}
        refreshControl={<RefreshControl refreshing={aggiornamento} onRefresh={ricarica} tintColor={colori.testo} />}
        ListEmptyComponent={
          !aggiornamento ? <Text style={[ui.secondario, { textAlign: "center", marginTop: 40 }]}>Nessun servizio</Text> : undefined
        }
        renderItem={({ item }) => <RigaCorsa corsa={item} />}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Nuova corsa"
        style={({ pressed }) => [stili.fab, { opacity: pressed ? 0.85 : 1 }]}
        onPress={() => router.push({ pathname: "/nuova-corsa", params: { data } })}
      >
        <Text style={stili.fabTesto}>+</Text>
      </Pressable>
    </View>
  );
}

function RigaCorsa({ corsa }: { corsa: Corsa }) {
  const stato = statoCorrente(corsa.stato_servizio);
  return (
    <Pressable onPress={() => router.push({ pathname: "/corsa/[id]", params: { id: corsa.id, data: corsa.data } })}>
      {({ pressed }) => (
        <Card style={{ gap: spazi.s, opacity: pressed ? 0.85 : stato === "completato" ? 0.7 : 1 }}>
          <View style={stili.rigaTop}>
            <Text style={stili.ora}>{hhmm(corsa.ora_partenza)}</Text>
            <Badge testo={LABEL_STATO[stato]} colore={COLORE_STATO[stato]} />
          </View>
          <Text style={ui.testo} numberOfLines={1}>
            {corsa.origine}
          </Text>
          <Text style={ui.secondario} numberOfLines={1}>
            → {corsa.destinazione}
          </Text>
          {(corsa.cliente_nome || corsa.importo > 0) && (
            <View style={stili.rigaTop}>
              <Text style={ui.secondario}>{corsa.cliente_nome ?? ""}</Text>
              <Text style={ui.secondario}>{corsa.importo > 0 ? euro(corsa.importo) : ""}</Text>
            </View>
          )}
        </Card>
      )}
    </Pressable>
  );
}

const stili = StyleSheet.create({
  giorno: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spazi.l,
    paddingTop: spazi.m,
  },
  freccia: { color: colori.primarioChiaro, fontSize: 34, paddingHorizontal: spazi.m },
  riepilogo: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: spazi.l, paddingTop: spazi.s },
  rigaTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  ora: { color: colori.testo, fontSize: 20, fontWeight: "700", fontVariant: ["tabular-nums"] },
  fab: {
    position: "absolute",
    right: spazi.xl,
    bottom: spazi.xl + 16,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colori.primario,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  fabTesto: { color: "#fff", fontSize: 32, lineHeight: 34, fontWeight: "400" },
});
