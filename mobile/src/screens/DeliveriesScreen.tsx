import { useEffect, useState } from "react";
import { FlatList, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { setStringAsync } from "expo-clipboard";
import type { User } from "@firebase/auth";
import { canCapture, getDelivery, listDeliveries, messageFor, type Delivery, type DeliveryStatus } from "../api";
import { deliveryTitle, rejectionReason, searchDeliveries } from "../delivery-contract";
import { Button, colors, ErrorBox, Field, Footer, Loading, SuccessBox, ui } from "../ui";

const statusText: Record<DeliveryStatus, [string, string, string]> = {
  PENDENTE: ["Aguardando comprovante", colors.amberBg, colors.amber],
  COMPROVADO: ["Aguardando conferência", colors.violetBg, colors.violet],
  CONFERIDO: ["Conferida", colors.greenBg, colors.green],
  REJEITADO: ["Comprovante rejeitado", colors.redBg, colors.red],
};
const filters = [
  { label: "Todas", value: undefined },
  { label: "Pendentes", value: "PENDENTE" },
  { label: "Rejeitadas", value: "REJEITADO" },
  { label: "Aguardando conferência", value: "COMPROVADO" },
  { label: "Conferidas", value: "CONFERIDO" },
] as const;

export function DeliveryStatusBadge({ status }: { status: DeliveryStatus }) {
  const [label, backgroundColor, color] = statusText[status] ?? [status, colors.pale, colors.navy];
  return (
    <View style={[styles.badge, { backgroundColor }]}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[ui.label, { color, fontSize: 11, flexShrink: 1 }]}>{label}</Text>
    </View>
  );
}

export default function DeliveriesScreen({ user, onOpen, notice = "", created, status, onStatus, onBack }: {
  user: User; onOpen: (delivery: Delivery) => void; notice?: string; created?: Delivery;
  status?: DeliveryStatus; onStatus?: (status: "PENDENTE" | "REJEITADO") => void; onBack?: () => void;
}) {
  const [items, setItems] = useState<Delivery[]>(() => created ? [created] : []);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState<{ cursor: string | null; status?: DeliveryStatus }>({ cursor: null, status });
  const [search, setSearch] = useState("");
  const visible = searchDeliveries(items, search);

  useEffect(() => {
    const request = new AbortController();
    void listDeliveries(user, query.cursor, request.signal, query.status).then(page => {
      if (request.signal.aborted) return;
      setItems(previous => query.cursor ? Array.from(new Map([...previous, ...page.itens].map(item => [item.id, item])).values()) : page.itens);
      setCursor(page.proximoCursor);
    }).catch((cause: unknown) => {
      if (!request.signal.aborted) setError(messageFor(cause));
    }).finally(() => {
      if (!request.signal.aborted) setLoading(false);
    });
    return () => request.abort();
  }, [user, query]);

  function reload(next: string | null, filter = query.status) {
    setLoading(true);
    setError("");
    setQuery({ cursor: next, status: filter });
  }

  return (
    <FlatList style={ui.fill} contentContainerStyle={ui.content} data={visible} keyboardShouldPersistTaps="handled"
      keyExtractor={item => item.id} refreshing={loading && items.length > 0} onRefresh={() => reload(null)}
      ListHeaderComponent={
        <View style={{ gap: 8 }}>
          {onBack ? <Button label="Voltar à captura" secondary onPress={onBack} /> : null}
          <View>
            <Text style={ui.eyebrow}>ENTREGAS</Text>
            <Text accessibilityRole="header" style={ui.title}>{onStatus ? "Entregas para captura" : "Entregas e comprovantes"}</Text>
          </View>
          {onStatus ? (
            <View style={styles.filters} accessibilityRole="tablist" accessibilityLabel="Status para captura">
              <StatusFilter label="Pendentes" selected={status === "PENDENTE"} onPress={() => onStatus("PENDENTE")} />
              <StatusFilter label="Rejeitadas" selected={status === "REJEITADO"} onPress={() => onStatus("REJEITADO")} />
            </View>
          ) : (
            <>
              <Text style={ui.muted}>Consulte suas entregas e acompanhe os comprovantes.</Text>
              <View style={ui.card}>
                <Field label="Buscar entregas" icon="magnify" placeholder="NF-e, documento ou destinatário" value={search} onChangeText={setSearch} />
                <ScrollView horizontal keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }}
                  contentContainerStyle={styles.filters} accessibilityRole="tablist" accessibilityLabel="Filtrar por status">
                  {filters.map(({ label, value }) => (
                    <StatusFilter key={label} label={label} selected={query.status === value} onPress={() => {
                      if (query.status === value) return;
                      setItems([]);
                      setCursor(null);
                      setLoading(true);
                      setError("");
                      setQuery({ cursor: null, status: value });
                    }} />
                  ))}
                </ScrollView>
                {search.trim() && cursor ? <Text style={ui.muted}>A busca considera as entregas carregadas.</Text> : null}
              </View>
            </>
          )}
          {notice ? <SuccessBox>{notice}</SuccessBox> : null}
          {error ? <><ErrorBox>{error}</ErrorBox><Button label="Tentar novamente" secondary onPress={() => reload(query.cursor)} /></> : null}
        </View>
      }
      ListEmptyComponent={loading ? <Loading label="Carregando entregas..." /> : !error ? (
        <View style={ui.card}><Text style={ui.heading}>{search.trim() ? "Nenhuma entrega encontrada" :
          query.status ? "Nenhuma entrega neste status" : "Nenhuma entrega atribuída"}</Text></View>
      ) : undefined}
      renderItem={({ item }) => {
        const reason = rejectionReason(item);
        return (
          <Pressable accessibilityRole="button" onPress={() => onOpen(item)}
            style={({ pressed }) => [ui.card, pressed && { borderColor: colors.blue, backgroundColor: colors.pale }]}>
            <View style={styles.deliveryHeading}>
              <MaterialCommunityIcons name="file-document-outline" size={21} color={colors.blue} aria-hidden />
              <View style={{ flex: 1 }}>
                <Text style={ui.heading}>{deliveryTitle(item)}</Text>
                <Text style={ui.muted}>{item.destinatario || "Destinatário não informado"}</Text>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={20} color={colors.muted} aria-hidden />
            </View>
            <DeliveryStatusBadge status={item.status} />
            {reason ? <Text style={ui.text}>{reason}</Text> : null}
          </Pressable>
        );
      }}
      ListFooterComponent={<>
        {cursor ? <Button label={search.trim() ? "Buscar em mais entregas" : "Carregar mais"} secondary disabled={loading} onPress={() => reload(cursor)} /> : null}
        <Footer />
      </>}
    />
  );
}

function StatusFilter({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="tab" aria-selected={selected} onPress={onPress}
      style={[styles.filter, selected && { backgroundColor: colors.pale, borderColor: colors.pale }]}>
      <Text style={[ui.label, { color: selected ? colors.blue : colors.muted }]}>{label}</Text>
    </Pressable>
  );
}

function AccessKey({ value }: { value: string }) {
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
        {state === "copied" ? <Text style={[ui.muted, { color: colors.green }]}>Chave copiada</Text> : null}
        {state === "failed" ? <Text style={[ui.muted, { color: colors.red }]}>Não foi possível copiar a chave.</Text> : null}
      </View>
    </View>
  );
}

export function DeliveryDetail({ user, initial, onBack, onCapture }: {
  user: User; initial: Delivery; onBack: () => void; onCapture: (delivery: Delivery) => void;
}) {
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
      <View>
        <Text style={ui.eyebrow}>ENTREGAS</Text>
        <Text accessibilityRole="header" style={ui.title}>Detalhes da entrega</Text>
      </View>
      <View style={ui.card}>
        <Text style={ui.heading}>{deliveryTitle(delivery)}</Text>
        <DeliveryStatusBadge status={delivery.status} />
        {reason ? <ErrorBox>Motivo da rejeição: {reason}</ErrorBox> : null}
        {canCapture(delivery) && !loading && !error ? (
          <Button label={delivery.status === "REJEITADO" ? "Reenviar comprovante" : "Capturar comprovante"}
            onPress={() => onCapture(delivery)} />
        ) : null}
        <Text style={ui.label}>Destinatário</Text>
        <Text style={ui.text}>{delivery.destinatario || "Não informado"}</Text>
        {delivery.emitente ? <View><Text style={ui.label}>Emitente</Text><Text style={ui.text}>{delivery.emitente}</Text></View> : null}
        {typeof delivery.valorTotal === "number" ? <View><Text style={ui.label}>Valor da NF-e</Text>
          <Text style={ui.text}>{delivery.valorTotal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}</Text>
        </View> : null}
        {delivery.chaveNFe ? <AccessKey key={delivery.chaveNFe} value={delivery.chaveNFe} /> : null}
      </View>
      {loading ? <Loading label="Carregando detalhes..." /> : null}
      {error ? <><ErrorBox>{error}</ErrorBox><Button label="Tentar novamente" secondary onPress={refresh} /></> : null}
      {delivery.comprovante ? (
        <View style={ui.card}>
          <Text style={ui.heading}>Comprovante registrado</Text>
          {delivery.comprovante.arquivoUrl && !photoFailed ? (
            <Image source={{ uri: delivery.comprovante.arquivoUrl }} accessibilityLabel="Foto do comprovante"
              style={styles.proofImage} resizeMode="contain" onError={() => setPhotoFailed(true)} />
          ) : delivery.comprovante.statusArquivo === "ARQUIVO_AUSENTE" ? (
            <Text style={ui.muted}>A foto do comprovante não está mais disponível.</Text>
          ) : photoFailed || delivery.comprovante.statusArquivo === "STORAGE_INDISPONIVEL" ? (
            <><ErrorBox>Não foi possível abrir a foto do comprovante.</ErrorBox><Button label="Atualizar foto" secondary onPress={refresh} /></>
          ) : <Text style={ui.muted}>Nenhuma foto disponível para visualizar.</Text>}
          {delivery.comprovante.recebedorNome ? <Text style={ui.text}>Recebido por {delivery.comprovante.recebedorNome}</Text> : null}
          {delivery.comprovante.dataHoraEntrega ? <Text style={ui.muted}>
            {new Date(delivery.comprovante.dataHoraEntrega).toLocaleString("pt-BR")}
          </Text> : null}
        </View>
      ) : null}
      <Footer />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", maxWidth: "100%",
    gap: 6, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  filters: { flexDirection: "row", gap: 7 },
  filter: { minHeight: 44, minWidth: 44, justifyContent: "center", paddingHorizontal: 12, borderRadius: 8,
    borderWidth: 1, borderColor: colors.line },
  deliveryHeading: { flexDirection: "row", alignItems: "center", gap: 9 },
  proofImage: { width: "100%", height: 230, borderRadius: 10, backgroundColor: colors.bg },
});
