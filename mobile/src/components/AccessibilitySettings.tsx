import { useEffect, useRef, useState, type ComponentRef } from "react";
import { AccessibilityInfo, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { appearances, defaults, sizes, strengths, visionModes } from "../accessibility";
import { useAccessibility } from "../accessibility-context";
import { Button, useUi } from "../ui";
import { DeliveryStatusBadge } from "./StatusBadge";

export function AccessibilityTrigger() {
  const { openSettings } = useAccessibility();
  const { colors } = useUi();
  const ref = useRef<ComponentRef<typeof View>>(null);
  const [focused, setFocused] = useState(false);

  return (
    <Pressable ref={ref} accessibilityRole="button" accessibilityLabel="Acessibilidade"
      onPress={() => openSettings(ref.current)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={({ pressed }) => [styles.trigger, {
        borderColor: focused ? colors.focus : pressed ? colors.controlLine : "transparent",
        backgroundColor: focused || pressed ? colors.accentTint : "transparent",
      }]}>
      <MaterialCommunityIcons name="human" size={23} color={colors.accent} importantForAccessibility="no" aria-hidden />
    </Pressable>
  );
}

function Option({ label, selected, disabled, onPress }: {
  label: string; selected: boolean; disabled: boolean; onPress: () => void;
}) {
  const { ui, colors } = useUi();
  const [focused, setFocused] = useState(false);
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected, disabled }} disabled={disabled}
      onPress={onPress} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={({ pressed }) => [styles.option, {
        borderColor: focused || pressed ? colors.focus : selected && !disabled ? colors.accent : colors.controlLine,
        backgroundColor: selected && !disabled ? colors.accentTint : colors.panel,
      }]}>
      {selected && <MaterialCommunityIcons name="check" size={17}
        color={disabled ? colors.muted : colors.accent} importantForAccessibility="no" aria-hidden />}
      <Text style={[ui.label, styles.optionText, disabled && { color: colors.muted }]}>{label}</Text>
    </Pressable>
  );
}

function Choices<Key extends string>({ label, options, value, change, disabled = false }: {
  label: string; options: Record<Key, string>; value: Key; change: (key: Key) => void; disabled?: boolean;
}) {
  const { ui } = useUi();
  const ids = Object.keys(options) as Key[];
  return (
    <View style={styles.group}>
      <Text accessibilityRole="header" style={ui.heading}>{label}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.options}>
        {ids.map(key => <Option key={key} selected={value === key} disabled={disabled}
          label={options[key]} onPress={() => change(key)} />)}
      </View>
    </View>
  );
}

export default function AccessibilitySettings() {
  const { preferences, change, settingsOpen, closeSettings, reduceMotion, restoreSettingsFocus } = useAccessibility();
  const { ui, colors } = useUi();
  const title = useRef<ComponentRef<typeof Text>>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (settingsOpen) {
      wasOpen.current = true;
    } else if (wasOpen.current && Platform.OS === "android") {
      wasOpen.current = false;
      const frame = requestAnimationFrame(restoreSettingsFocus);
      return () => cancelAnimationFrame(frame);
    }
  }, [settingsOpen, restoreSettingsFocus]);

  return (
    <Modal visible={settingsOpen} onRequestClose={closeSettings} onDismiss={restoreSettingsFocus}
      animationType={reduceMotion || Platform.OS === "android" ? "none" : "fade"}
      onShow={() => {
        if (Platform.OS !== "web" && title.current) AccessibilityInfo.sendAccessibilityEvent(title.current, "focus");
      }}>
      <SafeAreaView style={ui.fill} accessibilityViewIsModal onAccessibilityEscape={closeSettings}>
        <ScrollView contentContainerStyle={[ui.content, styles.panel]}>
          <Text ref={title} accessible accessibilityRole="header" style={ui.title}>Acessibilidade</Text>
          <Choices label="Aparência" options={appearances} value={preferences.appearance} change={appearance => change({ appearance })} />
          <Choices label="Paleta para daltonismo" options={visionModes} value={preferences.vision} change={vision => change({ vision })} />
          <Choices label="Intensidade da paleta" options={strengths} value={preferences.strength}
            disabled={preferences.vision === "standard"} change={strength => change({ strength })} />
          <Choices label="Tamanho do texto" options={sizes} value={preferences.size} change={size => change({ size })} />
          <View style={ui.card}>
            <Text accessibilityRole="header" style={ui.heading}>Prévia de estados</Text>
            <View style={styles.options}>
              <DeliveryStatusBadge status="PENDENTE" label="Pendente" />
              <DeliveryStatusBadge status="CONFERIDO" />
              <DeliveryStatusBadge status="REJEITADO" label="Rejeitada" />
            </View>
          </View>
          <View style={[styles.actions, { borderTopColor: colors.line }]}>
            <Button label="Restaurar padrão" onPress={() => change(defaults)} secondary />
            <Button label="Fechar" onPress={closeSettings} />
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  trigger: { minWidth: 48, minHeight: 48, borderWidth: 1, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  panel: { gap: 22, paddingBottom: 24 },
  group: { gap: 8 },
  options: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "flex-start" },
  option: { minHeight: 48, minWidth: 48, maxWidth: "100%", borderWidth: 1, borderRadius: 10,
    flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 8 },
  optionText: { flexShrink: 1 },
  actions: { borderTopWidth: 1, paddingTop: 16, gap: 8 },
});
