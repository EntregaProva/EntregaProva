import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Alert, BackHandler, Platform, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useFonts, Poppins_400Regular, Poppins_600SemiBold, Poppins_700Bold } from "@expo-google-fonts/poppins";
import { onAuthStateChanged, signOut, type Auth, type User } from "@firebase/auth";
import { getMobileAuth } from "./src/session";
import type { Delivery } from "./src/api";
import DriverHeader from "./src/components/DriverHeader";
import AccountPrivacy from "./src/components/AccountPrivacy";
import { activeDriverTab, backFromDriverScreen, type DriverScreen, type DriverTab } from "./src/driver-navigation";
import LoginScreen from "./src/screens/LoginScreen";
import OverviewScreen from "./src/screens/OverviewScreen";
import DeliveriesScreen, { DeliveryDetail } from "./src/screens/DeliveriesScreen";
import CaptureScreen from "./src/screens/CaptureScreen";
import CaptureHomeScreen from "./src/screens/CaptureHomeScreen";
import { Button, ErrorBox, Loading, Logo, useUi } from "./src/ui";
import { AccessibilityProvider, useAccessibility } from "./src/accessibility-context";
import AccessibilitySettings from "./src/components/AccessibilitySettings";
import { clearCaptureDrafts, countCaptureDrafts, setCaptureExit } from "./src/capture-drafts";
import { useProofOutbox } from "./src/use-proof-outbox";

type Account = { kind: "loading" } | { kind: "signedOut" } | { kind: "driver"; user: User; tenantId: string } | { kind: "blocked"; reason: string };

export default function App() {
  return <SafeAreaProvider><AccessibilityProvider><AppContent /></AccessibilityProvider></SafeAreaProvider>;
}

function AppContent() {
  const { ready, theme } = useAccessibility();
  const { ui } = useUi();
  const [fontsLoaded, fontError] = useFonts({ Poppins_400Regular, Poppins_600SemiBold, Poppins_700Bold });
  return (
    <SafeAreaView style={ui.fill}>
      <StatusBar style={theme.statusBar} />
      {ready && (fontsLoaded || fontError) ? <Session /> : <Loading label="Carregando EntregaProva..." />}
      {ready && <AccessibilitySettings />}
    </SafeAreaView>
  );
}

function Session() {
  const { ui } = useUi();
  const [auth, setAuth] = useState<Auth | null>(null);
  const [account, setAccount] = useState<Account>({ kind: "loading" });
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  const [privacy, setPrivacy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const exitPending = useRef(false);

  useEffect(() => {
    let stop: (() => void) | undefined;
    let active = true;
    let generation = 0;
    void getMobileAuth().then(result => {
      if (!active) return;
      setAuth(result);
      stop = onAuthStateChanged(result, user => {
        const current = ++generation;
        if (!user) { setAccount({ kind: "signedOut" }); return; }
        setAccount({ kind: "loading" });
        void user.getIdTokenResult(true).catch((cause: unknown) => {
          if (cause && typeof cause === "object" && "code" in cause && cause.code === "auth/network-request-failed") {
            return user.getIdTokenResult();
          }
          throw cause;
        }).then(({ claims }) => {
          if (!active || current !== generation) return;
          setAccount(claims.role === "driver" && typeof claims.tenantId === "string" && claims.tenantId
            ? { kind: "driver", user, tenantId: claims.tenantId }
            : { kind: "blocked", reason: "Entre com uma conta de motorista vinculada a uma empresa. Use o site para concluir o primeiro acesso." });
        }).catch(() => {
          if (active && current === generation) setAccount({ kind: "blocked", reason: "Não foi possível verificar sua sessão. Saia e entre novamente." });
        });
      });
    }).catch(() => { if (active) setError("Não foi possível iniciar o login. Verifique a conexão e tente novamente."); });
    return () => { active = false; stop?.(); };
  }, [attempt]);

  if (error && !auth) return (
    <View style={ui.center}>
      <Logo /><ErrorBox>{error}</ErrorBox>
      <Button label="Tentar novamente" onPress={() => { setError(""); retry(value => value + 1); }} />
    </View>
  );
  if (!auth || account.kind === "loading") return <Loading label="Verificando sessão..." />;
  if (account.kind === "signedOut") return <LoginScreen auth={auth} />;

  const leave = async () => {
    if (exitPending.current) return;
    exitPending.current = true;
    setError("");
    const scope = account.kind === "driver" ? { uid: account.user.uid, tenantId: account.tenantId } : null;
    try {
      const count = scope ? countCaptureDrafts(scope) : 0;
      const confirm = () => {
        if (!count) return Promise.resolve(true);
        const message = `Canhotos pendentes no aparelho: ${count}. Ao sair, essas fotos serão apagadas.`;
        return new Promise<boolean>(resolve => {
          Alert.alert("Sair da conta?", message, [
            { text: "Voltar", style: "cancel", onPress: () => resolve(false) },
            { text: "Sair e apagar", style: "destructive", onPress: () => resolve(true) },
          ], { cancelable: true, onDismiss: () => resolve(false) });
        });
      };
      if (!await confirm()) return;
      setLeaving(true);
      if (scope) {
        setCaptureExit(scope, true);
        clearCaptureDrafts(scope);
      }
      await signOut(auth);
    } catch {
      setError("Não foi possível concluir a saída e limpar os canhotos. Tente novamente.");
    } finally {
      if (scope) setCaptureExit(scope, false);
      setLeaving(false);
      exitPending.current = false;
    }
  };
  if (account.kind === "blocked") return (
    <View style={ui.center}>
      <Logo /><ErrorBox>{account.reason}</ErrorBox>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
      {auth.currentUser && <>
        <Button label="Conta e privacidade" secondary onPress={() => setPrivacy(true)} />
        <AccountPrivacy user={auth.currentUser} visible={privacy} close={() => setPrivacy(false)} />
      </>}
      <Button label="Sair" onPress={() => void leave()} />
    </View>
  );

  return <DriverApp key={`${account.user.uid}:${account.tenantId}`} user={account.user}
    tenantId={account.tenantId} onSignOut={() => void leave()} error={error} leaving={leaving} />;
}

function DriverApp({ user, tenantId, onSignOut, error, leaving }: {
  user: User; tenantId: string; onSignOut: () => void; error: string; leaving: boolean;
}) {
  const { ui } = useUi();
  const [screen, setScreen] = useState<DriverScreen>({ kind: "overview" });
  const [notice, setNotice] = useState("");
  const [created, setCreated] = useState<Delivery>();
  const [privacy, setPrivacy] = useState(false);
  const [eligibleStatus, setEligibleStatus] = useState<"PENDENTE" | "REJEITADO">("PENDENTE");
  const capturing = screen.kind === "proof" || screen.kind === "standalone";
  const [scope] = useState(() => ({ uid: user.uid, tenantId }));
  const outbox = useProofOutbox(user, scope, capturing || leaving);
  const lastAnnounced = useRef(0);

  const back = useCallback(() => setScreen(backFromDriverScreen), []);
  const navigate = (tab: DriverTab) => setScreen({ kind: tab });

  useEffect(() => {
    if (Platform.OS !== "android" || screen.kind === "overview" || capturing) return;
    const handler = BackHandler.addEventListener("hardwareBackPress", () => { back(); return true; });
    return () => handler.remove();
  }, [screen.kind, capturing, back]);

  useEffect(() => {
    if (!outbox.confirmed || outbox.confirmed === lastAnnounced.current) return;
    lastAnnounced.current = outbox.confirmed;
    if (Platform.OS === "ios") void AccessibilityInfo.isScreenReaderEnabled().then(enabled => {
      if (enabled) AccessibilityInfo.announceForAccessibility("Envio de canhoto confirmado.");
    });
  }, [outbox.confirmed]);

  if (leaving) return <Loading label="Limpando os canhotos e saindo da conta..." />;

  return (
    <>
      <DriverHeader active={activeDriverTab(screen)} locked={capturing} email={user.email ?? ""} onSignOut={onSignOut}
        onSelect={navigate} onAccount={() => setPrivacy(true)} />
      <AccountPrivacy user={user} visible={privacy} close={() => setPrivacy(false)} />
      {error ? <ErrorBox>{error}</ErrorBox> : null}
      {!capturing && (outbox.pending > 0 || outbox.blocked > 0 || outbox.confirmed > 0 || outbox.issue) && (
        <View style={ui.content} accessibilityLiveRegion="polite">
          {outbox.issue ? <ErrorBox>{outbox.issue}</ErrorBox> : null}
          {outbox.pending > 0 && <Text style={ui.text}>
            {outbox.running ? "Enviando canhotos guardados…" : `Canhotos aguardando envio: ${outbox.pending}.`}
          </Text>}
          {outbox.blocked > 0 && <Text style={ui.text}>
            Canhotos que precisam de revisão: {outbox.blocked}. Reabra a captura para corrigir.
          </Text>}
          {outbox.confirmed > 0 && <Text style={ui.text}>Canhotos enviados nesta sessão: {outbox.confirmed}.</Text>}
          {(outbox.pending > 0 || outbox.issue) && <Button label="Tentar enviar agora" secondary onPress={outbox.retry} disabled={outbox.running} />}
        </View>
      )}
      {screen.kind === "overview" ? (
        <OverviewScreen key={outbox.confirmed} user={user} onNavigate={navigate} onOpen={delivery => setScreen({ kind: "detail", delivery, from: "overview" })} />
      ) : screen.kind === "deliveries" ? (
        <DeliveriesScreen key={`deliveries-${outbox.confirmed}`} user={user} notice={notice} created={created} onOpen={delivery => {
          setNotice("");
          setCreated(undefined);
          setScreen({ kind: "detail", delivery, from: "deliveries" });
        }} />
      ) : screen.kind === "capture" ? (
        <CaptureHomeScreen onScan={() => setScreen({ kind: "standalone" })} onEligible={() => setScreen({ kind: "eligible" })} />
      ) : screen.kind === "eligible" ? (
        <DeliveriesScreen key={`${eligibleStatus}-${outbox.confirmed}`} user={user} status={eligibleStatus} onBack={back} onStatus={setEligibleStatus}
          onOpen={delivery => setScreen({ kind: "detail", delivery, from: "eligible" })} />
      ) : screen.kind === "detail" ? (
        <DeliveryDetail key={`${screen.delivery.id}-${outbox.confirmed}`} initial={screen.delivery} user={user} onBack={back}
          onCapture={delivery => setScreen({ ...screen, kind: "proof", delivery })} />
      ) : (
        <CaptureScreen user={user} tenantId={tenantId} delivery={screen.kind === "proof" ? screen.delivery : undefined} onBack={back} onComplete={created => {
          setCreated(created);
          setNotice("Comprovante enviado. A entrega aguarda conferência.");
          setScreen({ kind: "deliveries" });
        }} />
      )}
    </>
  );
}
