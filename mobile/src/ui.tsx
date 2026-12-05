import { useState, type ComponentProps, type ReactNode } from "react";
import {
  ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View,
  type TextInputProps,
} from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";

export const colors = {
  navy: "#102A56", blue: "#075DBA", pale: "#EAF3FF", bg: "#F4F7FB",
  text: "#243247", muted: "#536174", line: "#E1E8F0",
  green: "#12623F", greenBg: "#E5F8EE", red: "#A61B1B", redBg: "#FDEAEA",
  amber: "#795600", amberBg: "#FFF4D8", violet: "#6444B5", violetBg: "#F2EFFF", white: "#FFFFFF",
};
export type IconName = ComponentProps<typeof MaterialCommunityIcons>["name"];

export const ui = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  content: { width: "100%", maxWidth: 640, alignSelf: "center", padding: 14, gap: 13 },
  title: { fontFamily: "Poppins_700Bold", fontSize: 26, color: colors.navy, lineHeight: 34 },
  heading: { fontFamily: "Poppins_600SemiBold", fontSize: 17, color: colors.navy },
  text: { fontFamily: "Poppins_400Regular", fontSize: 14, color: colors.text, lineHeight: 22 },
  muted: { fontFamily: "Poppins_400Regular", fontSize: 13, color: colors.muted, lineHeight: 21 },
  label: { fontFamily: "Poppins_600SemiBold", fontSize: 13, color: colors.navy },
  eyebrow: { fontFamily: "Poppins_700Bold", letterSpacing: 1.05, color: colors.muted, fontSize: 11 },
  card: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 16, gap: 10 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 14 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  logo: { width: 154, height: 40 },
});

const styles = StyleSheet.create({
  button: { minHeight: 48, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingVertical: 10, paddingHorizontal: 16, backgroundColor: colors.blue },
  secondary: { backgroundColor: colors.pale, borderWidth: 1, borderColor: "#DAE7F5" },
  disabled: { opacity: 0.5 },
  buttonText: { color: colors.white, fontFamily: "Poppins_600SemiBold", fontSize: 14, textAlign: "center" },
  secondaryText: { color: colors.blue },
  inputRow: { flexDirection: "row", alignItems: "center", backgroundColor: colors.white,
    borderColor: colors.line, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12 },
  input: { flex: 1, minWidth: 0, minHeight: 46, paddingHorizontal: 0, paddingVertical: 10, color: colors.text,
    fontFamily: "Poppins_400Regular", fontSize: 16 },
  alert: { padding: 12, borderRadius: 10, borderWidth: 1 },
  footer: { paddingVertical: 13, textAlign: "center", fontSize: 11 },
});

export function Logo({ compact = false }: { compact?: boolean }) {
  return <Image source={require("../assets/logo.png")} style={[ui.logo, compact && { width: 110, height: 36 }]} resizeMode="contain" accessibilityLabel="EntregaProva" />;
}

export function Button({ label, onPress, secondary, disabled }: {
  label: string; onPress: () => void; secondary?: boolean; disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled) }} disabled={disabled}
      onPress={onPress} style={({ pressed }) => [styles.button, secondary && styles.secondary, (disabled || pressed) && styles.disabled]}>
      <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, icon, action, onFocus, onBlur, ...props }: TextInputProps & {
  label: string; icon?: IconName; action?: ReactNode;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={ui.label}>{label}</Text>
      <View style={[styles.inputRow, focused && { borderColor: colors.blue }, icon && { gap: 8 }]}>
        {icon ? <MaterialCommunityIcons name={icon} size={19} color={colors.muted} aria-hidden /> : null}
        <TextInput {...props} accessibilityLabel={label} style={styles.input} placeholderTextColor={colors.muted}
          onFocus={event => { setFocused(true); onFocus?.(event); }} onBlur={event => { setFocused(false); onBlur?.(event); }} />
        {action}
      </View>
    </View>
  );
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return <View style={[styles.alert, { backgroundColor: colors.redBg, borderColor: "#F3CDCD" }]}>
    <Text accessibilityRole="alert" style={[ui.text, { color: colors.red }]}>{children}</Text>
  </View>;
}

export function SuccessBox({ children }: { children: ReactNode }) {
  return <View style={[styles.alert, { backgroundColor: colors.greenBg, borderColor: "#C0E4D2" }]}>
    <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={[ui.text, { color: colors.green }]}>{children}</Text>
  </View>;
}

export function Footer() {
  return <Text style={[ui.muted, styles.footer]}>© {new Date().getFullYear()} EntregaProva · Controle de entregas e comprovantes</Text>;
}

export function Loading({ label }: { label: string }) {
  return <View style={ui.center}><ActivityIndicator color={colors.blue} /><Text style={ui.muted}>{label}</Text></View>;
}
