import { useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { FirebaseError } from "@firebase/app";
import { signInWithEmailAndPassword, type Auth } from "@firebase/auth";
import { Button, colors, ErrorBox, Field, Footer, Logo, ui } from "../ui";

export default function LoginScreen({ auth }: { auth: Auth }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function enter() {
    if (busy || !email.trim() || !password) return;
    setError("");
    setBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (cause: unknown) {
      if (cause instanceof FirebaseError && cause.code === "auth/network-request-failed") {
        setError("Não foi possível conectar ao login. Verifique sua conexão.");
      } else if (cause instanceof FirebaseError && cause.code === "auth/too-many-requests") {
        setError("Muitas tentativas. Aguarde alguns minutos e tente de novo.");
      } else {
        setError("Confira seu e-mail e sua senha.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <ScrollView style={ui.fill} contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }} keyboardShouldPersistTaps="handled">
      <View style={[ui.content, styles.layout]}>
        <View style={[ui.card, styles.login]}>
          <View style={styles.brand}><Logo /></View>
          <View style={styles.intro}>
            <Text accessibilityRole="header" style={ui.title}>Entrar</Text>
            <Text style={ui.muted}>Acompanhe suas entregas e registre comprovantes em campo.</Text>
          </View>
          <Field label="E-mail" icon="email-outline" keyboardType="email-address" autoCapitalize="none" autoComplete="email"
            placeholder="Seu e-mail" value={email} onChangeText={setEmail} editable={!busy} />
          <Field label="Senha" icon="lock-outline" secureTextEntry={!showPassword} autoComplete="current-password"
            placeholder="Sua senha" value={password} onChangeText={setPassword} editable={!busy} onSubmitEditing={() => void enter()}
            action={<Pressable accessibilityRole="button" accessibilityLabel={showPassword ? "Ocultar senha" : "Mostrar senha"}
              onPress={() => setShowPassword(value => !value)} style={styles.visibility}>
              <MaterialCommunityIcons name={showPassword ? "eye-off-outline" : "eye-outline"} size={20} color={colors.muted} />
            </Pressable>} />
          {error ? <ErrorBox>{error}</ErrorBox> : null}
          <Button label={busy ? "Entrando..." : "Entrar"} disabled={busy || !email.trim() || !password} onPress={() => void enter()} />
          <Button label="Primeiro acesso pelo site" secondary onPress={() => {
            void Linking.openURL("https://entregaprova.web.app/").catch(() => setError("Não foi possível abrir o site."));
          }} />
        </View>
        <Footer />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  layout: { maxWidth: 420, paddingHorizontal: 16, gap: 8 },
  login: { padding: 20, borderRadius: 16, gap: 14 },
  brand: { alignItems: "center", marginBottom: 6 },
  intro: { gap: 4, marginBottom: 4 },
  visibility: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center", marginRight: -8 },
});
