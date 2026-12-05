import type { ReactNode } from "react";
import {
  ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View,
  type TextInputProps,
} from "react-native";

export const colors = {
  navy: "#102A56", blue: "#086AD8", pale: "#EAF3FF", bg: "#F4F7FB",
  text: "#243247", muted: "#536174", line: "#E1E8F0",
  green: "#168153", red: "#A12222", white: "#FFFFFF",
};

export const ui = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.bg },
  content: { width: "100%", maxWidth: 640, alignSelf: "center", padding: 18, gap: 16 },
  title: { fontFamily: "Poppins_700Bold", fontSize: 26, color: colors.navy, lineHeight: 34 },
  heading: { fontFamily: "Poppins_600SemiBold", fontSize: 17, color: colors.navy },
  text: { fontFamily: "Poppins_400Regular", fontSize: 14, color: colors.text, lineHeight: 22 },
  muted: { fontFamily: "Poppins_400Regular", fontSize: 13, color: colors.muted, lineHeight: 21 },
  label: { fontFamily: "Poppins_600SemiBold", fontSize: 13, color: colors.navy },
  card: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 14, padding: 16, gap: 10 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 14 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  logo: { width: 154, height: 40 },
});

const styles = StyleSheet.create({
  button: { minHeight: 48, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingVertical: 10, paddingHorizontal: 16, backgroundColor: colors.blue },
  secondary: { backgroundColor: colors.pale },
  disabled: { opacity: 0.5 },
  buttonText: { color: colors.white, fontFamily: "Poppins_600SemiBold", fontSize: 14, textAlign: "center" },
  secondaryText: { color: colors.navy },
  input: { backgroundColor: colors.white, borderColor: "#CDD7E4", borderWidth: 1, minHeight: 48, borderRadius: 8,
    paddingHorizontal: 12, paddingVertical: 10, color: colors.text, fontFamily: "Poppins_400Regular", fontSize: 15 },
  alert: { padding: 12, borderRadius: 9, backgroundColor: "#FFF1F1", borderColor: "#F3CDCD", borderWidth: 1 },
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

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={ui.label}>{label}</Text>
      <TextInput {...props} accessibilityLabel={label} style={styles.input} placeholderTextColor={colors.muted} />
    </View>
  );
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return <View style={styles.alert}><Text accessibilityRole="alert" style={[ui.text, { color: colors.red }]}>{children}</Text></View>;
}

export function Loading({ label }: { label: string }) {
  return <View style={ui.center}><ActivityIndicator color={colors.blue} /><Text style={ui.muted}>{label}</Text></View>;
}
