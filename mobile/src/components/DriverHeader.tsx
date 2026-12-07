import { useEffect, useState } from "react";
import { AppState, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { pingApi } from "../api";
import type { DriverTab } from "../driver-navigation";
import { Logo, useUi } from "../ui";
import { useAccessibility } from "../accessibility-context";
import { AccessibilityTrigger } from "./AccessibilitySettings";

const tabs = [
  { id: "overview", label: "Visão geral", icon: "view-dashboard-outline" },
  { id: "deliveries", label: "Entregas", icon: "truck-outline" },
  { id: "capture", label: "Capturar", icon: "camera-outline" },
] as const;

function ApiStatus() {
  const { theme } = useAccessibility();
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
  const color = status === "online" ? theme.semantic.good : status === "offline" ? theme.semantic.error : theme.semantic.waiting;
  const icon = status === "online" ? "circle" : status === "offline" ? "alert-circle-outline" : "circle-outline";
  return <View accessible accessibilityLabel={label} accessibilityLiveRegion="polite" aria-live="polite">
    <MaterialCommunityIcons name={icon} size={14} color={color} importantForAccessibility="no" aria-hidden />
  </View>;
}

export default function DriverHeader({ email, active, locked, onSelect, onSignOut, onAccount }: {
  email: string; active: DriverTab; locked: boolean;
  onSelect: (tab: DriverTab) => void; onSignOut: () => void; onAccount: () => void;
}) {
  const { ui, colors, scaleText } = useUi();
  const { fontScale, width } = useWindowDimensions();
  const stackTabs = width < 375 || scaleText(13) * fontScale > 16;
  return (
    <View style={[styles.shell, { backgroundColor: colors.surface, borderBottomColor: colors.line }]}>
      <View style={styles.context}>
        <View style={styles.brand}>
          <Logo compact />
          <ApiStatus />
        </View>
        <View style={styles.actions}>
          <AccessibilityTrigger />
          {!locked && <Pressable accessibilityRole="button" accessibilityLabel="Conta e privacidade"
            style={styles.action} onPress={onAccount}>
            <View style={[styles.avatar, { backgroundColor: colors.accentTint }]}><Text style={ui.label}>{email.slice(0, 2).toUpperCase() || "?"}</Text></View>
          </Pressable>}
          {!locked ? <Pressable accessibilityRole="button" onPress={onSignOut} style={styles.action}>
            <Text style={ui.label}>Sair</Text>
          </Pressable> : null}
        </View>
      </View>
      {!locked ? (
        <View style={styles.tabs} accessibilityRole="tablist" accessibilityLabel="Menu principal">
          {tabs.map(({ id, label, icon }) => {
            const selected = id === active;
            const color = selected ? colors.accent : colors.muted;
            return (
              <Pressable key={id} accessibilityRole="tab" accessibilityLabel={label}
                accessibilityState={{ selected }} aria-selected={selected} onPress={() => onSelect(id)}
                style={({ pressed }) => [styles.tab, stackTabs && styles.stackedTab,
                  (selected || pressed) && { backgroundColor: colors.accentTint }]}>
                <MaterialCommunityIcons name={icon} size={19} color={color} importantForAccessibility="no" aria-hidden />
                <Text style={[ui.label, styles.tabLabel, { color }]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { borderBottomWidth: 1 },
  context: { width: "100%", maxWidth: 640, alignSelf: "center", minHeight: 58, paddingHorizontal: 12,
    flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6 },
  brand: { flexDirection: "row", alignItems: "center", gap: 4 },
  actions: { flexDirection: "row", alignItems: "center", gap: 2, marginLeft: "auto" },
  avatar: { minWidth: 32, minHeight: 32, paddingHorizontal: 4, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  action: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
  tabs: { width: "100%", maxWidth: 640, alignSelf: "center", flexDirection: "row", gap: 4,
    paddingHorizontal: 12, paddingTop: 3, paddingBottom: 7 },
  tab: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6,
    minHeight: 48, minWidth: 48, paddingHorizontal: 4, paddingVertical: 6, borderRadius: 9 },
  stackedTab: { flexDirection: "column", gap: 3 },
  tabLabel: { flexShrink: 1, maxWidth: "100%", textAlign: "center" },
});
