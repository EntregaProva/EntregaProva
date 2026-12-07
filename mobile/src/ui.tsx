import { useMemo, useState, type ReactNode } from "react";
import {
  ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View,
  type TextInputProps,
} from "react-native";
import { useAccessibility } from "./accessibility-context";

const logo = require("../assets/logo.png");
const styles = StyleSheet.create({
  content: { width: "100%", maxWidth: 640, alignSelf: "center", padding: 18, gap: 16 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 14 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  logo: { width: 154, height: 40 },
  compactLogo: { width: 110, height: 36 },
  button: { minHeight: 48, borderWidth: 1, borderRadius: 10, alignItems: "center", justifyContent: "center",
    paddingVertical: 10, paddingHorizontal: 16 },
  input: { borderWidth: 1, minHeight: 48, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10 },
  alert: { padding: 12, borderRadius: 9, borderWidth: 1 },
});

export function useUi() {
  const { theme } = useAccessibility();
  const { colors, scaleText } = theme;
  const ui = useMemo(() => ({
    content: styles.content, center: styles.center, row: styles.row,
    fill: { flex: 1, backgroundColor: colors.background },
    title: { fontFamily: "Poppins_700Bold", fontSize: scaleText(26), color: colors.heading, lineHeight: scaleText(34) },
    heading: { fontFamily: "Poppins_600SemiBold", fontSize: scaleText(17), color: colors.heading, lineHeight: scaleText(25) },
    text: { fontFamily: "Poppins_400Regular", fontSize: scaleText(14), color: colors.text, lineHeight: scaleText(22) },
    muted: { fontFamily: "Poppins_400Regular", fontSize: scaleText(13), color: colors.muted, lineHeight: scaleText(21) },
    label: { fontFamily: "Poppins_600SemiBold", fontSize: scaleText(13), color: colors.heading, lineHeight: scaleText(20) },
    card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 16, gap: 10 },
  }), [colors, scaleText]);
  return { ui, colors, scaleText };
}

export function Logo({ compact = false }: { compact?: boolean }) {
  const { theme } = useAccessibility();
  return <Image source={logo}
    style={[styles.logo, compact && styles.compactLogo, theme.monochromeLogo && { tintColor: theme.colors.heading }]}
    resizeMode="contain" accessible accessibilityLabel="EntregaProva" />;
}

export function Button({ label, onPress, secondary, disabled }: {
  label: string; onPress: () => void; secondary?: boolean; disabled?: boolean;
}) {
  const { ui, colors, scaleText } = useUi();
  const [focused, setFocused] = useState(false);
  const muted = Boolean(disabled);
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: muted }} disabled={disabled} onPress={onPress}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={({ pressed }) => [styles.button, {
        backgroundColor: muted ? colors.panel : secondary || pressed ? colors.accentTint : colors.accent,
        borderColor: focused || pressed ? colors.focus : muted || secondary ? colors.controlLine : colors.accent,
      }]}>
      {({ pressed }) => <Text style={[ui.label, {
        fontSize: scaleText(14), lineHeight: scaleText(21), textAlign: "center",
        color: muted ? colors.muted : secondary || pressed ? colors.heading : colors.onAccent,
      }]}>{label}</Text>}
    </Pressable>
  );
}

export function Field({ label, style, onFocus, onBlur, ...props }: TextInputProps & { label: string }) {
  const { ui, colors, scaleText } = useUi();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={ui.label}>{label}</Text>
      <TextInput {...props} accessibilityLabel={label} placeholderTextColor={colors.muted} cursorColor={colors.accent}
        onFocus={event => { setFocused(true); onFocus?.(event); }}
        onBlur={event => { setFocused(false); onBlur?.(event); }}
        style={[styles.input, ui.text, {
          backgroundColor: colors.surface, borderColor: focused ? colors.focus : colors.controlLine,
          fontSize: scaleText(15), lineHeight: scaleText(22),
        }, style]} />
    </View>
  );
}

export function ErrorBox({ children }: { children: ReactNode }) {
  const { ui, colors } = useUi();
  return <View style={[styles.alert, { backgroundColor: colors.errorTint, borderColor: colors.error }]}>
    <Text accessibilityRole="alert" style={[ui.text, { color: colors.error }]}>{children}</Text>
  </View>;
}

export function Loading({ label }: { label: string }) {
  const { ui, colors } = useUi();
  return <View style={ui.center}><ActivityIndicator color={colors.accent} /><Text style={ui.muted}>{label}</Text></View>;
}
