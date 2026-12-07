import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { User } from "@firebase/auth";
import { listDeliveries, messageFor, type Delivery } from "../api";
import { deliveryTitle } from "../delivery-contract";
import type { DriverTab } from "../driver-navigation";
import { Button, ErrorBox, Loading, useUi } from "../ui";
import { DeliveryStatusBadge } from "../components/StatusBadge";

export default function OverviewScreen({ user, onNavigate, onOpen }: {
  user: User; onNavigate: (tab: DriverTab) => void; onOpen: (delivery: Delivery) => void;
}) {
  const { ui, colors } = useUi();
  const [deliveries, setDeliveries] = useState<Delivery[] | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    void listDeliveries(user, null, request.signal).then(({ itens }) => {
      if (!request.signal.aborted) setDeliveries(itens);
    }).catch((cause: unknown) => {
      if (!request.signal.aborted) setError(messageFor(cause));
    });
    return () => request.abort();
  }, [user, attempt]);

  const firstName = user.displayName?.trim().split(/\s+/)[0];
  const metrics = [
    { label: "Total na página", value: deliveries?.length },
    { label: "Aguardando comprovante", value: deliveries?.filter(item => item.status === "PENDENTE" || item.status === "REJEITADO").length },
    { label: "Aguardando conferência", value: deliveries?.filter(item => item.status === "COMPROVADO").length },
    { label: "Conferidas", value: deliveries?.filter(item => item.status === "CONFERIDO").length },
  ];

  return (
    <ScrollView style={ui.fill} contentContainerStyle={ui.content}>
      <View style={[ui.card, { backgroundColor: colors.accentTint }]}>
        <Text style={ui.label}>PAINEL DA OPERAÇÃO</Text>
        <Text accessibilityRole="header" style={ui.title}>{firstName ? `Olá, ${firstName}` : "Visão geral"}</Text>
        <Text style={ui.text}>Acompanhe cada entrega e encontre a próxima etapa da sua rotina.</Text>
        <Button label="Continuar minhas entregas" onPress={() => onNavigate("deliveries")} />
      </View>
      <View style={styles.metrics}>
        {metrics.map(({ label, value }) => (
          <View key={label} style={[ui.card, styles.metric]}>
            <Text style={ui.muted}>{label}</Text>
            <Text style={ui.heading}>{value ?? "—"}</Text>
          </View>
        ))}
      </View>
      <View style={ui.card}>
        <Text accessibilityRole="header" style={ui.heading}>Entregas recentes</Text>
        {error ? <><ErrorBox>{error}</ErrorBox><Button label="Tentar novamente" secondary onPress={() => {
          setError(""); setAttempt(value => value + 1);
        }} /></> : !deliveries ? <Loading label="Carregando suas entregas..." /> : null}
        {deliveries?.length === 0 ? <Text style={ui.muted}>Nenhuma entrega para mostrar.</Text> : null}
        {deliveries?.slice(0, 5).map(delivery => (
          <Pressable key={delivery.id} accessibilityRole="button" onPress={() => onOpen(delivery)} style={[styles.recent, { borderColor: colors.line }]}>
            <Text style={ui.label}>{deliveryTitle(delivery)}</Text>
            <Text style={ui.muted}>{delivery.destinatario || "Destinatário não informado"}</Text>
            <DeliveryStatusBadge status={delivery.status} />
          </Pressable>
        ))}
        <Button label="Ver lista completa" secondary onPress={() => onNavigate("deliveries")} />
      </View>
      <View style={ui.card}>
        <Text accessibilityRole="header" style={ui.heading}>Ações da sua rotina</Text>
        <Button label="Registrar comprovante" onPress={() => onNavigate("capture")} />
        <Button label="Ver minhas entregas" secondary onPress={() => onNavigate("deliveries")} />
        <Text style={ui.muted}>Do documento à conferência, cada etapa fica vinculada à entrega.</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  metric: { flexBasis: "46%", flexGrow: 1 },
  recent: { minHeight: 48, gap: 4, paddingVertical: 10, borderTopWidth: 1 },
});
