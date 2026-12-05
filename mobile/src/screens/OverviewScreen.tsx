import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import type { User } from "@firebase/auth";
import { listDeliveries, messageFor, type Delivery } from "../api";
import { deliveryTitle } from "../delivery-contract";
import type { DriverTab } from "../driver-navigation";
import { Button, colors, ErrorBox, Footer, Loading, ui } from "../ui";
import { DeliveryStatusBadge } from "./DeliveriesScreen";

export default function OverviewScreen({ user, onNavigate, onOpen }: {
  user: User; onNavigate: (tab: DriverTab) => void; onOpen: (delivery: Delivery) => void;
}) {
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
    { label: "Total na página", value: deliveries?.length, icon: "package-variant-closed", color: colors.blue, background: colors.pale },
    { label: "Aguardando comprovante", value: deliveries?.filter(item => item.status === "PENDENTE" || item.status === "REJEITADO").length,
      icon: "camera-outline", color: colors.amber, background: colors.amberBg },
    { label: "Aguardando conferência", value: deliveries?.filter(item => item.status === "COMPROVADO").length,
      icon: "checkbox-marked-outline", color: colors.violet, background: colors.violetBg },
    { label: "Conferidas", value: deliveries?.filter(item => item.status === "CONFERIDO").length,
      icon: "check", color: colors.green, background: colors.greenBg },
  ] as const;

  return (
    <ScrollView style={ui.fill} contentContainerStyle={ui.content}>
      <View style={[ui.card, styles.welcome]}>
        <View style={styles.routeMark} pointerEvents="none" aria-hidden>
          <MaterialCommunityIcons name="map-marker-path" size={110} color="#D8E9FB" />
        </View>
        <Text style={ui.eyebrow}>PAINEL DA OPERAÇÃO</Text>
        <Text accessibilityRole="header" style={ui.title}>{firstName ? `Olá, ${firstName}` : "Visão geral"}</Text>
        <Text style={ui.text}>Acompanhe cada entrega e encontre a próxima etapa da sua rotina.</Text>
        <Button label="Continuar minhas entregas" onPress={() => onNavigate("deliveries")} />
      </View>
      <View style={styles.metrics}>
        {metrics.map(({ label, value, icon, color, background }) => (
          <View key={label} style={[ui.card, styles.metric]}>
            <View style={[styles.iconTile, { backgroundColor: background }]}>
              <MaterialCommunityIcons name={icon} size={19} color={color} aria-hidden />
            </View>
            <Text style={ui.muted}>{label}</Text>
            <Text style={[ui.title, styles.metricValue]}>{value?.toLocaleString("pt-BR") ?? "—"}</Text>
          </View>
        ))}
      </View>
      <View style={ui.card}>
        <View style={[ui.row, styles.recentHeader]}>
          <View style={{ flexShrink: 1 }}>
            <Text style={ui.eyebrow}>MOVIMENTAÇÃO</Text>
            <Text accessibilityRole="header" style={ui.heading}>Entregas recentes</Text>
          </View>
          <Pressable accessibilityRole="button" onPress={() => onNavigate("deliveries")} style={styles.subtle}>
            <Text style={[ui.label, styles.link]}>Ver lista completa</Text>
            <MaterialCommunityIcons name="arrow-right" size={15} color={colors.blue} aria-hidden />
          </Pressable>
        </View>
        {error ? <><ErrorBox>{error}</ErrorBox><Button label="Tentar novamente" secondary onPress={() => {
          setError(""); setAttempt(value => value + 1);
        }} /></> : !deliveries ? <Loading label="Carregando suas entregas..." /> : null}
        {deliveries?.length === 0 ? (
          <View style={styles.flow}><MaterialCommunityIcons name="file-document-outline" size={22} color={colors.blue} aria-hidden />
            <Text style={ui.muted}>Nenhuma entrega para mostrar.</Text>
          </View>
        ) : null}
        {deliveries?.slice(0, 5).map(delivery => (
          <Pressable key={delivery.id} accessibilityRole="button" onPress={() => onOpen(delivery)} style={styles.recent}>
            <View style={[styles.iconTile, { backgroundColor: colors.pale }]}>
              <MaterialCommunityIcons name="file-document-outline" size={19} color={colors.blue} aria-hidden />
            </View>
            <View style={styles.recentText}>
              <Text style={ui.label}>{deliveryTitle(delivery)}</Text>
              <Text style={ui.muted}>{delivery.destinatario || "Destinatário não informado"}</Text>
              <DeliveryStatusBadge status={delivery.status} />
            </View>
          </Pressable>
        ))}
      </View>
      <View style={ui.card}>
        <Text style={ui.eyebrow}>PRÓXIMA ETAPA</Text>
        <Text accessibilityRole="header" style={ui.heading}>Ações da sua rotina</Text>
        <Pressable accessibilityRole="button" onPress={() => onNavigate("capture")} style={styles.primaryAction}>
          <View style={[styles.iconTile, { backgroundColor: colors.pale }]}>
            <MaterialCommunityIcons name="camera-outline" size={19} color={colors.blue} aria-hidden />
          </View>
          <View style={styles.recentText}>
            <Text style={ui.label}>Registrar comprovante</Text>
            <Text style={ui.muted}>Envie a foto e os dados de recebimento.</Text>
          </View>
          <MaterialCommunityIcons name="arrow-right" size={17} color={colors.muted} aria-hidden />
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => onNavigate("deliveries")} style={styles.secondaryAction}>
          <MaterialCommunityIcons name="truck-outline" size={19} color={colors.muted} aria-hidden />
          <Text style={[ui.label, { flex: 1 }]}>Ver minhas entregas</Text>
          <MaterialCommunityIcons name="arrow-right" size={17} color={colors.muted} aria-hidden />
        </Pressable>
        <View style={styles.flow}>
          <MaterialCommunityIcons name="map-marker-path" size={20} color={colors.blue} aria-hidden />
          <View style={styles.recentText}>
            <Text style={ui.label}>Do documento à conferência</Text>
            <Text style={ui.muted}>As etapas ficam vinculadas ao registro da entrega.</Text>
          </View>
        </View>
      </View>
      <Footer />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  welcome: { padding: 18, borderRadius: 16, backgroundColor: "#F4F8FE", borderColor: "#D9E7F4", overflow: "hidden" },
  routeMark: { position: "absolute", right: -12, top: 12, width: 135, height: 135, borderRadius: 70, borderWidth: 1,
    borderColor: "#DFEBFA", alignItems: "center", justifyContent: "center" },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  metric: { flexBasis: "46%", flexGrow: 1, borderRadius: 12, padding: 12, gap: 5 },
  metricValue: { fontSize: 22, lineHeight: 28 },
  iconTile: { width: 34, height: 34, alignItems: "center", justifyContent: "center", borderRadius: 9 },
  recentHeader: { alignItems: "flex-end", flexWrap: "wrap", gap: 4 },
  recent: { flexDirection: "row", alignItems: "center", minHeight: 44, gap: 10,
    paddingVertical: 10, borderTopWidth: 1, borderColor: colors.line },
  recentText: { flex: 1, gap: 4 },
  subtle: { flexDirection: "row", gap: 4, alignItems: "center", minHeight: 44 },
  link: { color: colors.blue, fontSize: 12 },
  primaryAction: { flexDirection: "row", alignItems: "center", gap: 9, minHeight: 44, padding: 10,
    borderRadius: 10, borderWidth: 1, borderColor: "#D8E6F3", backgroundColor: "#F5F9FE" },
  secondaryAction: { flexDirection: "row", alignItems: "center", gap: 9, minHeight: 44 },
  flow: { flexDirection: "row", alignItems: "flex-start", backgroundColor: "#F8FAFC", borderRadius: 9, padding: 11, gap: 9 },
});
