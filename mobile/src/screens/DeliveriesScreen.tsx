import { useEffect, useState } from "react";
import { FlatList, Image, Pressable, ScrollView, Text, View } from "react-native";
import { setStringAsync } from "expo-clipboard";
import type { User } from "@firebase/auth";
import { canCapture, getDelivery, listDeliveries, messageFor, type Delivery, type DeliveryStatus } from "../api";
import { deliveryTitle, rejectionReason } from "../delivery-contract";
import { Button, ErrorBox, Loading, useUi } from "../ui";
import { DeliveryStatusBadge } from "../components/StatusBadge";

export default function DeliveriesScreen({ user, onOpen, notice = "", created, status, onStatus, onBack }: {
  user: User; onOpen: (delivery: Delivery) => void; notice?: string; created?: Delivery;
  status?: DeliveryStatus; onStatus?: (status: "PENDENTE" | "REJEITADO") => void; onBack?: () => void;
}) {
  const { ui, colors } = useUi();
  const [items, setItems] = useState<Delivery[]>(() => created ? [created] : []);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState<{ cursor: string | null }>({ cursor: null });

  useEffect(() => {
    const request = new AbortController();
    void listDeliveries(user, query.cursor, request.signal, status).then(page => {
      if (request.signal.aborted) return;
      setItems(previous => query.cursor ? Array.from(new Map([...previous, ...page.itens].map(item => [item.id, item])).values()) : page.itens);
      setCursor(page.proximoCursor);
    }).catch((cause: unknown) => {
      if (!request.signal.aborted) setError(messageFor(cause));
    }).finally(() => {
      if (!request.signal.aborted) setLoading(false);
    });
    return () => request.abort();
  }, [user, query, status]);

  function reload(next: string | null) {
    setLoading(true);
    setError("");
    setQuery({ cursor: next });
  }

  return (
    <FlatList style={ui.fill} contentContainerStyle={ui.content} data={items}
      keyExtractor={item => item.id} refreshing={loading && items.length > 0} onRefresh={() => reload(null)}
      ListHeaderComponent={
        <View style={{ gap: 8 }}>
          {onBack ? <Button label="Voltar à captura" secondary onPress={onBack} /> : null}
          <Text accessibilityRole="header" style={ui.title}>{onStatus ? "Entregas para captura" : "Minhas entregas"}</Text>
          {onStatus ? (
            <View style={[ui.row, { justifyContent: "flex-start", flexWrap: "wrap" }]}>
              <Button label="Pendentes" secondary={status !== "PENDENTE"} onPress={() => onStatus("PENDENTE")} />
              <Button label="Rejeitadas" secondary={status !== "REJEITADO"} onPress={() => onStatus("REJEITADO")} />
            </View>
          ) : <Text style={ui.muted}>Consulte suas entregas e registre os comprovantes.</Text>}
          {notice ? <Text accessibilityRole="alert" style={[ui.label, { color: colors.good }]}>{notice}</Text> : null}
          {error ? <><ErrorBox>{error}</ErrorBox><Button label="Tentar novamente" secondary onPress={() => reload(null)} /></> : null}
        </View>
      }
      ListEmptyComponent={loading ? <Loading label="Carregando entregas..." /> : !error ? (
        <View style={ui.card}><Text style={ui.heading}>{onStatus ? "Nenhuma entrega neste status" : "Nenhuma entrega atribuída"}</Text></View>
      ) : undefined}
      renderItem={({ item }) => {
        const reason = rejectionReason(item);
        return (
          <Pressable accessibilityRole="button" onPress={() => onOpen(item)}
            style={({ pressed }) => [ui.card, pressed && { borderColor: colors.accent, backgroundColor: colors.accentTint }]}>
            <Text style={ui.heading}>{deliveryTitle(item)}</Text>
            <Text style={ui.text}>{item.destinatario || "Destinatário não informado"}</Text>
            <DeliveryStatusBadge status={item.status} />
            {reason ? <Text style={ui.text}>{reason}</Text> : null}
          </Pressable>
        );
      }}
      ListFooterComponent={cursor ? <Button label="Carregar mais" secondary disabled={loading} onPress={() => reload(cursor)} /> : undefined}
    />
  );
}

function AccessKey({ value }: { value: string }) {
  const { ui, colors } = useUi();
  const [state, setState] = useState<"idle" | "copying" | "copied" | "failed">("idle");
  const canCopy = /^\d{44}$/.test(value);

  useEffect(() => {
    if (state !== "copied") return;
    const timer = setTimeout(() => setState("idle"), 3_000);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    setState("copying");
    try {
      setState(await setStringAsync(value) ? "copied" : "failed");
    } catch {
      setState("failed");
    }
  }

  return (
    <View style={{ gap: 6 }}>
      <View style={[ui.row, { flexWrap: "wrap" }]}>
        <Text style={ui.label}>Chave da NF-e</Text>
        {canCopy ? <Button label="Copiar chave" secondary disabled={state === "copying"} onPress={() => void copy()} /> : null}
      </View>
      <Text selectable style={ui.muted}>{value}</Text>
      <View accessibilityLiveRegion="polite">
        {state === "copied" ? <Text style={[ui.muted, { color: colors.good }]}>Chave copiada</Text> : null}
        {state === "failed" ? <Text style={[ui.muted, { color: colors.error }]}>Não foi possível copiar a chave.</Text> : null}
      </View>
    </View>
  );
}

export function DeliveryDetail({ user, initial, onBack, onCapture }: {
  user: User; initial: Delivery; onBack: () => void; onCapture: (delivery: Delivery) => void;
}) {
  const { ui } = useUi();
  const [delivery, setDelivery] = useState(initial);
  const [error, setError] = useState("");
  const [photoFailed, setPhotoFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [attempt, retry] = useState(0);
  const reason = rejectionReason(delivery);
  useEffect(() => {
    const request = new AbortController();
    void getDelivery(user, initial.id, request.signal).then(result => {
      if (!request.signal.aborted) setDelivery(result);
    }).catch((cause: unknown) => {
      if (!request.signal.aborted) setError(messageFor(cause));
    }).finally(() => { if (!request.signal.aborted) setLoading(false); });
    return () => request.abort();
  }, [user, initial.id, attempt]);

  function refresh() {
    setLoading(true);
    setError("");
    setPhotoFailed(false);
    retry(value => value + 1);
  }

  return (
    <ScrollView style={ui.fill} contentContainerStyle={ui.content}>
      <Button label="Voltar" secondary onPress={onBack} />
      <Text accessibilityRole="header" style={ui.title}>Detalhes da entrega</Text>
      <View style={ui.card}>
        <Text style={ui.heading}>{deliveryTitle(delivery)}</Text>
        <DeliveryStatusBadge status={delivery.status} />
        {reason ? <ErrorBox>{reason}</ErrorBox> : null}
        {canCapture(delivery) && !loading && !error ? (
          <Button label={delivery.status === "REJEITADO" ? "Reenviar comprovante" : "Capturar comprovante"}
            onPress={() => onCapture(delivery)} />
        ) : null}
        <Text style={ui.label}>Destinatário</Text>
        <Text style={ui.text}>{delivery.destinatario || "Não informado"}</Text>
        {delivery.chaveNFe ? <AccessKey key={delivery.chaveNFe} value={delivery.chaveNFe} /> : null}
      </View>
      {loading ? <Loading label="Carregando detalhes..." /> : null}
      {error ? <><ErrorBox>{error}</ErrorBox><Button label="Tentar novamente" secondary onPress={refresh} /></> : null}
      {delivery.comprovante?.arquivoUrl && !photoFailed ? (
        <View style={ui.card}>
          <Text style={ui.heading}>Comprovante registrado</Text>
          <Image source={{ uri: delivery.comprovante.arquivoUrl }} accessibilityLabel="Foto do comprovante"
            style={{ width: "100%", height: 230, borderRadius: 8 }} resizeMode="contain" onError={() => setPhotoFailed(true)} />
          {delivery.comprovante.recebedorNome ? <Text style={ui.text}>Recebido por {delivery.comprovante.recebedorNome}</Text> : null}
        </View>
      ) : null}
      {photoFailed ? <><ErrorBox>Não foi possível abrir a foto do comprovante.</ErrorBox><Button label="Atualizar foto" secondary onPress={refresh} /></> : null}
    </ScrollView>
  );
}
