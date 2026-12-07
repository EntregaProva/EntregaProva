import { useState } from "react";
import { Linking, ScrollView, Text, View } from "react-native";
import { FirebaseError } from "@firebase/app";
import { signInWithEmailAndPassword, type Auth } from "@firebase/auth";
import { Button, ErrorBox, Field, Logo, useUi } from "../ui";
import { AccessibilityTrigger } from "../components/AccessibilitySettings";

export default function LoginScreen({ auth }: { auth: Auth }) {
  const { ui } = useUi();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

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
      <View style={ui.content}>
        <View style={ui.card}>
          <View style={[ui.row, { flexWrap: "wrap" }]}><Logo /><AccessibilityTrigger /></View>
          <Text accessibilityRole="header" style={ui.title}>Entrar</Text>
          <Text style={ui.muted}>Acompanhe suas entregas e registre os comprovantes em campo.</Text>
          <Field label="E-mail" keyboardType="email-address" autoCapitalize="none" autoComplete="email"
            value={email} onChangeText={setEmail} editable={!busy} />
          <Field label="Senha" secureTextEntry autoComplete="current-password"
            value={password} onChangeText={setPassword} editable={!busy} onSubmitEditing={() => void enter()} />
          {error ? <ErrorBox>{error}</ErrorBox> : null}
          <Button label={busy ? "Entrando..." : "Entrar"} disabled={busy || !email.trim() || !password} onPress={() => void enter()} />
          <Button label="Primeiro acesso pelo site" secondary onPress={() => {
            void Linking.openURL("https://entregaprova.web.app/").catch(() => setError("Não foi possível abrir o site."));
          }} />
        </View>
      </View>
    </ScrollView>
  );
}
