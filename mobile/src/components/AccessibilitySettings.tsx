import { useEffect, useRef, useState, type ComponentRef } from "react";
import { AccessibilityInfo, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { appearances, defaults, sizes, strengths, visionModes } from "../accessibility";
import { useAccessibility } from "../accessibility-context";
import { Button, useUi } from "../ui";
import { useProofFeedback } from "../use-proof-feedback";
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
    <Pressable accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: selected, disabled }}
      aria-checked={selected} aria-disabled={disabled} disabled={disabled}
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

function SignalSwitch({ label, value, toggle }: { label: string; value: boolean; toggle: () => void }) {
  const { ui, colors } = useUi();
  const [focused, setFocused] = useState(false);
  return (
    <Pressable accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }} aria-checked={value}
      onPress={toggle} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={({ pressed }) => [styles.switchRow, {
        borderColor: focused || pressed ? colors.focus : colors.line, backgroundColor: colors.panel,
      }]}>
      <Text style={[ui.label, { flexShrink: 1 }]}>{label}</Text>
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden>
        <Switch value={value} accessible={false} tabIndex={-1}
          trackColor={{ false: colors.controlLine, true: colors.accent }}
          thumbColor={value ? colors.onAccent : colors.surface} />
      </View>
    </Pressable>
  );
}

export default function AccessibilitySettings() {
  const { preferences, change, settingsOpen, closeSettings, reduceMotion, restoreSettingsFocus } = useAccessibility();
  const { ui, colors } = useUi();
  const feedback = useProofFeedback();
  const title = useRef<ComponentRef<typeof View>>(null);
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
      aria-labelledby="mobile-accessibility-title"
      animationType={reduceMotion || Platform.OS === "android" ? "none" : "fade"}
      onShow={() => {
        if (!title.current) return;
        if (Platform.OS === "web") title.current.focus();
        else AccessibilityInfo.sendAccessibilityEvent(title.current, "focus");
      }}>
      <SafeAreaView style={ui.fill} accessibilityViewIsModal onAccessibilityEscape={closeSettings}>
        <ScrollView contentContainerStyle={[ui.content, styles.panel]}>
          <View ref={title} nativeID="mobile-accessibility-title" tabIndex={-1} accessible accessibilityRole="header">
            <Text style={ui.title}>Acessibilidade</Text>
          </View>
          <Choices label="Aparência" options={appearances} value={preferences.appearance} change={appearance => change({ appearance })} />
          <Choices label="Paleta para daltonismo" options={visionModes} value={preferences.vision} change={vision => change({ vision })} />
          <Choices label="Intensidade da paleta" options={strengths} value={preferences.strength}
            disabled={preferences.vision === "standard"} change={strength => change({ strength })} />
          <Choices label="Tamanho do texto" options={sizes} value={preferences.size} change={size => change({ size })} />
          <View style={styles.group}>
            <Text accessibilityRole="header" style={ui.heading}>Sinais de retorno</Text>
            <SignalSwitch label="Sinais sonoros" value={preferences.sound} toggle={() => change({ sound: !preferences.sound })} />
            <SignalSwitch label="Vibração" value={preferences.vibration} toggle={() => change({ vibration: !preferences.vibration })} />
          </View>
          <View style={ui.card}>
            <Text accessibilityRole="header" style={ui.heading}>Prévia de estados</Text>
            <View style={styles.options}>
              <DeliveryStatusBadge status="PENDENTE" label="Pendente" />
              <DeliveryStatusBadge status="CONFERIDO" />
              <DeliveryStatusBadge status="REJEITADO" label="Rejeitada" />
            </View>
          </View>
          <View style={[styles.actions, { borderTopColor: colors.line }]}>
            {(preferences.sound || preferences.vibration) &&
              <Button label="Testar sinais" onPress={() => feedback("captured")} secondary />}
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
  switchRow: { minHeight: 48, borderWidth: 1, borderRadius: 10, flexDirection: "row", alignItems: "center",
    justifyContent: "space-between", gap: 8, paddingHorizontal: 12, paddingVertical: 4 },
  actions: { borderTopWidth: 1, paddingTop: 16, gap: 8 },
});
