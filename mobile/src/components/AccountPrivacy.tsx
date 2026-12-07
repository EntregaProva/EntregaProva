import { useRef, useState } from "react";
import { Linking, Modal, ScrollView, Text } from "react-native";
import { EmailAuthProvider, reauthenticateWithCredential, type User } from "@firebase/auth";
import { SafeAreaView } from "react-native-safe-area-context";
import { accountDeletion, type AccountDeletion } from "../api";
import { Button, ErrorBox, Field, useUi } from "../ui";

const statuses = { RECEBIDA: "Solicitação recebida", EM_ANALISE: "Em análise", CONCLUIDA: "Concluída" };

export default function AccountPrivacy({ user, visible, close }: { user: User; visible: boolean; close: () => void }) {
  const { ui } = useUi();
  const fetching = useRef(false);
  const [password, setPassword] = useState("");
  const [result, setResult] = useState<AccountDeletion | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function update(confirm: boolean) {
    if (fetching.current || (confirm && (!user.email || !password))) return;
    fetching.current = true;
    setBusy(true);
    setError("");
    try {
      if (confirm && user.email) {
        await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
        await user.getIdToken(true);
      }
      setResult(await accountDeletion(user, confirm));
    } catch {
      setError(confirm ? "Não foi possível confirmar. Confira sua senha e a conexão." :
        "Não foi possível consultar a solicitação. Tente novamente.");
    } finally {
      setPassword("");
      setBusy(false);
      fetching.current = false;
    }
  }

  function leave() {
    if (fetching.current) return;
    setPassword("");
    setError("");
    close();
  }

  return <Modal visible={visible} animationType="none" onRequestClose={leave} onShow={() => void update(false)}>
    <SafeAreaView style={ui.fill}>
      <ScrollView contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={ui.title}>Conta e privacidade</Text>
        <Text style={ui.text}>A exclusão passa por análise. Documentos sujeitos a obrigações de guarda seguem o prazo aplicável.</Text>
        {result ? <Text style={ui.text} accessibilityLiveRegion="polite">
          {statuses[result.status]}. Protocolo {result.protocolo}.
        </Text> : <>
          <Field label="Confirme sua senha" secureTextEntry autoComplete="current-password" value={password}
            onChangeText={setPassword} editable={!busy} />
          <Button label="Solicitar exclusão" onPress={() => void update(true)} disabled={busy || !password} />
        </>}
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <Button label={busy ? "Consultando…" : "Consultar solicitação"} onPress={() => void update(false)} disabled={busy} secondary />
        <Button label="Privacidade e suporte" onPress={() => void Linking.openURL("https://entregaprova.web.app/conta.html")
          .catch(() => setError("Não foi possível abrir a página de suporte."))} secondary />
        <Button label="Fechar" onPress={leave} disabled={busy} secondary />
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}
