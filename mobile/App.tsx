import { useCallback, useEffect, useState } from "react";
import { BackHandler, Platform, Pressable, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import { useFonts, Poppins_400Regular, Poppins_600SemiBold, Poppins_700Bold } from "@expo-google-fonts/poppins";
import { onAuthStateChanged, signOut, type Auth, type User } from "@firebase/auth";
import { getMobileAuth } from "./src/session";
import type { Delivery } from "./src/api";
import LoginScreen from "./src/screens/LoginScreen";
import DeliveriesScreen, { DeliveryDetail } from "./src/screens/DeliveriesScreen";
import CaptureScreen from "./src/screens/CaptureScreen";
import { Button, ErrorBox, Loading, Logo, ui } from "./src/ui";

type Account = { kind: "loading" } | { kind: "signedOut" } | { kind: "driver"; user: User } | { kind: "blocked"; reason: string };

export default function App() {
  const [fontsLoaded, fontError] = useFonts({ Poppins_400Regular, Poppins_600SemiBold, Poppins_700Bold });
  return (
    <SafeAreaProvider>
      <SafeAreaView style={ui.fill}>
        <StatusBar style="dark" />
        {fontsLoaded || fontError ? <Session /> : <Loading label="Carregando EntregaProva..." />}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function Session() {
  const [auth, setAuth] = useState<Auth | null>(null);
  const [account, setAccount] = useState<Account>({ kind: "loading" });
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);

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
        void user.getIdTokenResult(true).then(({ claims }) => {
          if (!active || current !== generation) return;
          setAccount(claims.role === "driver" && typeof claims.tenantId === "string" && claims.tenantId
            ? { kind: "driver", user }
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

  const leave = () => {
    setError("");
    void signOut(auth).catch(() => setError("Não foi possível sair da conta. Tente novamente."));
  };
  if (account.kind === "blocked") return (
    <View style={ui.center}>
      <Logo /><ErrorBox>{account.reason}</ErrorBox>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
      <Button label="Sair" onPress={leave} />
    </View>
  );

  return <DriverApp key={account.user.uid} user={account.user} onSignOut={leave} error={error} />;
}

type Screen = { kind: "list" | "standalone" } | { kind: "detail" | "capture"; delivery: Delivery };

function DriverApp({ user, onSignOut, error }: { user: User; onSignOut: () => void; error: string }) {
  const [screen, setScreen] = useState<Screen>({ kind: "list" });
  const [notice, setNotice] = useState("");
  const [created, setCreated] = useState<Delivery>();

  const back = useCallback(() => {
    setScreen(previous => previous.kind === "capture" ? { kind: "detail", delivery: previous.delivery } : { kind: "list" });
  }, []);

  useEffect(() => {
    if (Platform.OS !== "android" || screen.kind !== "detail") return;
    const handler = BackHandler.addEventListener("hardwareBackPress", () => { back(); return true; });
    return () => handler.remove();
  }, [screen.kind, back]);

  return (
    <>
      <View style={[ui.content, ui.row, { paddingVertical: 10 }]}>
        <Logo />
        {screen.kind !== "capture" && screen.kind !== "standalone" ? (
          <Pressable accessibilityRole="button" onPress={onSignOut} style={{ padding: 12 }}>
            <Text style={ui.label}>Sair</Text>
          </Pressable>
        ) : null}
      </View>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
      {screen.kind === "list" ? (
        <DeliveriesScreen user={user} notice={notice} created={created} onScan={() => setScreen({ kind: "standalone" })} onOpen={delivery => {
          setNotice("");
          setScreen({ kind: "detail", delivery });
        }} />
      ) : screen.kind === "detail" ? (
        <DeliveryDetail key={screen.delivery.id} initial={screen.delivery} user={user} onBack={back}
          onCapture={delivery => setScreen({ kind: "capture", delivery })} />
      ) : (
        <CaptureScreen user={user} delivery={screen.kind === "capture" ? screen.delivery : undefined} onBack={back} onComplete={created => {
          setCreated(created);
          setNotice("Comprovante enviado. A entrega aguarda conferência.");
          setScreen({ kind: "list" });
        }} />
      )}
    </>
  );
}
