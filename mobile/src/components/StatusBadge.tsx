import { StyleSheet, Text, View } from "react-native";
import { useAccessibility } from "../accessibility-context";
import type { DeliveryStatus } from "../api";
import { useUi } from "../ui";

const statuses = {
  PENDENTE: { label: "Aguardando comprovante", symbol: "◷", tone: "waiting", width: 1 },
  COMPROVADO: { label: "Aguardando conferência", symbol: "◔", tone: "waiting", width: 1 },
  CONFERIDO: { label: "Conferida", symbol: "✓", tone: "good", width: 2 },
  REJEITADO: { label: "Comprovante rejeitado", symbol: "!", tone: "error", width: 1 },
} as const;

export function DeliveryStatusBadge({ status, label }: { status: DeliveryStatus; label?: string }) {
  const { theme } = useAccessibility();
  const { colors, ui } = useUi();
  const info = statuses[status] ?? { label: status, symbol: "•", tone: "waiting", width: 1 };
  const borderColor = theme.semantic[info.tone];
  const doubleBorder = info.tone === "error";
  return (
    <View accessible accessibilityLabel={label ?? info.label} style={[styles.badge, {
      backgroundColor: colors.panel, borderColor, borderWidth: info.width,
      borderStyle: info.tone === "waiting" ? "dashed" : "solid", padding: doubleBorder ? 2 : 0,
    }]}>
      <View style={[styles.content, doubleBorder && { borderColor, borderWidth: 1, borderRadius: 5 }]}>
        <Text style={[ui.label, { color: colors[info.tone] }]} importantForAccessibility="no" aria-hidden>{info.symbol}</Text>
        <Text style={[ui.label, { color: colors[info.tone], flexShrink: 1 }]}>{label ?? info.label}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { alignSelf: "flex-start", maxWidth: "100%", borderRadius: 8 },
  content: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, paddingVertical: 3 },
});
