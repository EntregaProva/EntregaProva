import { useEffect, useState } from "react";
import { AppState, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { pingApi } from "../api";
import type { DriverTab } from "../driver-navigation";
import { colors, Logo, ui } from "../ui";

const tabs = [
  { id: "overview", label: "Visão geral", icon: "view-dashboard-outline" },
  { id: "deliveries", label: "Entregas", icon: "truck-outline" },
  { id: "capture", label: "Capturar", icon: "camera-outline" },
] as const;

function ApiStatus() {
  const [status, setStatus] = useState<"checking" | "online" | "offline">("checking");
  useEffect(() => {
    let request: AbortController | undefined;
    function check() {
      request?.abort();
      const next = new AbortController();
      request = next;
      void pingApi(next.signal).then(online => {
        if (!next.signal.aborted) setStatus(online ? "online" : "offline");
      }).catch(() => {
        if (!next.signal.aborted) setStatus("offline");
      });
    }
    check();
    const timer = setInterval(() => { if (AppState.currentState === "active") check(); }, 30_000);
    const state = AppState.addEventListener("change", value => { if (value === "active") check(); });
    return () => { request?.abort(); clearInterval(timer); state.remove(); };
  }, []);
  const label = status === "online" ? "API on-line" : status === "offline" ? "API off-line" : "Verificando API";
  const color = status === "online" ? colors.green : status === "offline" ? colors.red : colors.muted;
  return <View style={styles.connection} accessibilityLiveRegion="polite">
    <View style={[styles.dot, { backgroundColor: color }]} />
    <Text style={[ui.muted, styles.connectionLabel]}>{label}</Text>
  </View>;
}

export default function DriverHeader({ email, active, locked, onSelect, onSignOut, onAccount }: {
  email: string; active: DriverTab; locked: boolean;
  onSelect: (tab: DriverTab) => void; onSignOut: () => void; onAccount: () => void;
}) {
  return (
    <View style={styles.shell}>
      <View style={styles.context}>
        <Logo compact />
        <View style={styles.account}>
          <ApiStatus />
          {!locked && <Pressable accessibilityRole="button" accessibilityLabel="Conta e privacidade"
            style={styles.signOut} onPress={onAccount}>
            <View style={styles.avatar}><Text style={ui.label}>{email.slice(0, 2).toUpperCase() || "?"}</Text></View>
          </Pressable>}
          {!locked ? <Pressable accessibilityRole="button" onPress={onSignOut} style={styles.signOut}>
            <Text style={ui.label}>Sair</Text>
          </Pressable> : null}
        </View>
      </View>
      {!locked ? (
        <ScrollView horizontal style={{ flexGrow: 0 }} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}
          accessibilityRole="tablist" accessibilityLabel="Menu principal">
          {tabs.map(({ id, label, icon }) => {
            const selected = id === active;
            const color = selected ? "#075DBA" : colors.muted;
            return (
              <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => onSelect(id)}
                style={({ pressed }) => [styles.tab, (selected || pressed) && { backgroundColor: colors.pale }]}>
                <MaterialCommunityIcons name={icon} size={19} color={color} />
                <Text style={[ui.label, { color }]}>{label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.line },
  context: { width: "100%", maxWidth: 640, alignSelf: "center", minHeight: 58, paddingHorizontal: 12,
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 },
  account: { flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 },
  connection: { flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 1 },
  connectionLabel: { fontSize: 11, lineHeight: 16, flexShrink: 1 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.pale, alignItems: "center", justifyContent: "center" },
  signOut: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
  tabs: { flexGrow: 1, flexDirection: "row", gap: 4, paddingHorizontal: 12, paddingTop: 3, paddingBottom: 7, justifyContent: "center" },
  tab: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44, minWidth: 44,
    paddingHorizontal: 10, borderRadius: 9 },
});
