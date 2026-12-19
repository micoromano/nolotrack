import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { Bottone, Campo, Card, stili as ui } from "@/components/ui";
import { accodaNuovaCorsa, sincronizza } from "@/lib/coda";
import { isoDataLocale, oraLocale } from "@/lib/date";
import { LABEL_PAGAMENTO } from "@/lib/servizio";
import { colori, spazi } from "@/theme";
import type { TipoPagamento } from "@/types";

const PAGAMENTI: TipoPagamento[] = ["cash", "carta", "uber", "noninc"];

const numero = (s: string) => {
  const n = parseFloat(s.replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

export default function NuovaCorsa() {
  const params = useLocalSearchParams<{ data?: string }>();
  const [data, setData] = useState(params.data ?? isoDataLocale());
  const [ora, setOra] = useState(oraLocale());
  const [origine, setOrigine] = useState("");
  const [destinazione, setDestinazione] = useState("");
  const [importo, setImporto] = useState("");
  const [mancia, setMancia] = useState("");
  const [pagamento, setPagamento] = useState<TipoPagamento>("cash");
  const [clienteNome, setClienteNome] = useState("");
  const [clienteTel, setClienteTel] = useState("");
  const [pax, setPax] = useState("1");
  const [note, setNote] = useState("");
  const [errore, setErrore] = useState<string | null>(null);

  function salva() {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return setErrore("Data nel formato AAAA-MM-GG");
    if (!/^\d{1,2}:\d{2}$/.test(ora)) return setErrore("Ora nel formato HH:MM");
    if (!origine.trim() || !destinazione.trim()) return setErrore("Partenza e arrivo sono obbligatori");

    accodaNuovaCorsa({
      data,
      ora_partenza: ora.padStart(5, "0"),
      origine: origine.trim(),
      destinazione: destinazione.trim(),
      tipo_pagamento: pagamento,
      importo: numero(importo),
      mancia: numero(mancia),
      note: note.trim() || null,
      cliente_nome: clienteNome.trim() || null,
      cliente_tel: clienteTel.trim() || null,
      n_pax: Math.max(1, Math.round(numero(pax)) || 1),
    });
    sincronizza().catch(() => {});
    router.back();
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={{ padding: spazi.l, gap: spazi.l, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
        <Card style={stili.gruppo}>
          <Text style={ui.titoloSezione}>Data e orario</Text>
          <View style={stili.riga}>
            <View style={{ flex: 1 }}>
              <Campo etichetta="Data" value={data} onChangeText={setData} placeholder="AAAA-MM-GG" />
            </View>
            <View style={{ flex: 1 }}>
              <Campo etichetta="Ora" value={ora} onChangeText={setOra} placeholder="HH:MM" keyboardType="numbers-and-punctuation" />
            </View>
          </View>
        </Card>
        <Card style={stili.gruppo}>
          <Text style={ui.titoloSezione}>Tratta</Text>
          <Campo etichetta="Partenza" value={origine} onChangeText={setOrigine} placeholder="Indirizzo di partenza" />
          <Campo etichetta="Arrivo" value={destinazione} onChangeText={setDestinazione} placeholder="Indirizzo di arrivo" />
        </Card>
        <Card style={stili.gruppo}>
          <Text style={ui.titoloSezione}>Pagamento</Text>
          <View style={stili.riga}>
            <View style={{ flex: 1 }}>
              <Campo etichetta="Importo €" value={importo} onChangeText={setImporto} keyboardType="decimal-pad" placeholder="0,00" />
            </View>
            <View style={{ flex: 1 }}>
              <Campo etichetta="Mancia €" value={mancia} onChangeText={setMancia} keyboardType="decimal-pad" placeholder="0,00" />
            </View>
          </View>

          <View style={{ gap: spazi.xs }}>
            <Text style={ui.etichetta}>Metodo di pagamento</Text>
            <View style={stili.griglia}>
              {PAGAMENTI.map((p) => (
                <Bottone
                  key={p}
                  titolo={LABEL_PAGAMENTO[p]}
                  variante={pagamento === p ? "primario" : "secondario"}
                  onPress={() => setPagamento(p)}
                  style={stili.cella}
                />
              ))}
            </View>
          </View>
        </Card>
        <Card style={stili.gruppo}>
          <Text style={ui.titoloSezione}>Passeggero</Text>
          <Campo etichetta="Cliente" value={clienteNome} onChangeText={setClienteNome} placeholder="Nome (facoltativo)" />
          <View style={stili.riga}>
            <View style={{ flex: 2 }}>
              <Campo etichetta="Telefono cliente" value={clienteTel} onChangeText={setClienteTel} keyboardType="phone-pad" placeholder="+39…" />
            </View>
            <View style={{ flex: 1 }}>
              <Campo etichetta="Pax" value={pax} onChangeText={setPax} keyboardType="number-pad" />
            </View>
          </View>
          <Campo etichetta="Note" value={note} onChangeText={setNote} multiline style={[ui.input, { minHeight: 80, textAlignVertical: "top" }]} />
        </Card>

        {errore && <Text style={{ color: colori.rosso }}>{errore}</Text>}
        <Bottone titolo="Salva corsa" onPress={salva} />
        <Text style={[ui.secondario, { textAlign: "center" }]}>Funziona anche offline: verrà inviata appena torna la rete.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const stili = StyleSheet.create({
  gruppo: { gap: spazi.m },
  riga: { flexDirection: "row", gap: spazi.m },
  griglia: { flexDirection: "row", flexWrap: "wrap", gap: spazi.s },
  cella: { flexGrow: 1, flexBasis: "45%" },
});
