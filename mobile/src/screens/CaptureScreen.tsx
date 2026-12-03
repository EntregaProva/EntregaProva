import { useEffect, useRef, useState } from "react";
import { AppState, BackHandler, Image, Linking, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions, type CameraCapturedPicture } from "expo-camera";
import { randomUUID } from "expo-crypto";
import type { User } from "@firebase/auth";
import { messageFor, sendProof, type Delivery } from "../api";
import { ApiError, proofAttempt } from "../delivery-contract";
import { discardPhoto, preparePhoto, readReceiver } from "../photo";
import { Button, colors, ErrorBox, Field, Loading, ui } from "../ui";

type Shot = Pick<CameraCapturedPicture, "uri" | "width" | "height"> & { capturedAt: string };

export default function CaptureScreen({ user, delivery, onBack, onComplete }: {
  user: User; delivery: Delivery; onBack: () => void; onComplete: () => void;
}) {
  const [shot, setShot] = useState<Shot | null>(null);
  useEffect(() => () => { if (shot) discardPhoto(shot.uri); }, [shot]);

  if (Platform.OS === "web") {
    return <View style={ui.center}><Text style={ui.heading}>Capturar comprovante</Text>
      <Text style={ui.muted}>A câmera e a leitura do canhoto estão disponíveis na build Android.</Text>
      <Button label="Voltar" secondary onPress={onBack} /></View>;
  }
  if (shot) {
    return <ReviewShot key={shot.uri} shot={shot} user={user} delivery={delivery}
      onBack={onBack} onRetake={() => setShot(null)} onComplete={onComplete} />;
  }
  return <TakePicture onBack={onBack} onPicture={setShot} />;
}

function TakePicture({ onBack, onPicture }: { onBack: () => void; onPicture: (shot: Shot) => void }) {
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const ref = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [taking, setTaking] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(false);
  const inFlight = useRef(false);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  useEffect(() => {
    if (permission?.canAskAgain !== false || permission.granted) return;
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") void getPermission().catch(() => {
        if (active.current) setError("Não foi possível conferir a permissão da câmera.");
      });
    });
    return () => subscription.remove();
  }, [getPermission, permission]);

  useEffect(() => {
    const handler = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!inFlight.current) onBack();
      return true;
    });
    return () => handler.remove();
  }, [onBack]);

  async function takePicture() {
    if (!ref.current || !ready || inFlight.current) return;
    inFlight.current = true;
    setTaking(true);
    setError("");
    const capturedAt = new Date().toISOString();
    try {
      const photo = await ref.current.takePictureAsync({ quality: 0.95 });
      if (!photo) throw new Error("Foto indisponível.");
      if (active.current) onPicture({ ...photo, capturedAt });
      else discardPhoto(photo.uri);
    } catch {
      if (active.current) setError("Não foi possível tirar a foto. Tente novamente.");
    } finally {
      inFlight.current = false;
      if (active.current) setTaking(false);
    }
  }

  if (!permission) return <Loading label="Verificando acesso à câmera..." />;
  if (!permission.granted) {
    return (
      <View style={ui.center}>
        <Text accessibilityRole="header" style={ui.heading}>Acesso à câmera</Text>
        <Text style={ui.muted}>Permita que o EntregaProva fotografe o canhoto.</Text>
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <Button label={permission.canAskAgain ? "Permitir acesso" : "Abrir configurações"} onPress={() => {
          const action = permission.canAskAgain ? requestPermission() : Linking.openSettings();
          void action.catch(() => setError("Não foi possível abrir as permissões da câmera."));
        }} />
        <Button label="Voltar" secondary onPress={onBack} />
      </View>
    );
  }

  return (
    <View style={ui.fill}>
      <View style={[ui.content, { paddingVertical: 12 }]}>
        <Text accessibilityRole="header" style={ui.heading}>Enquadre o canhoto</Text>
        <Text style={ui.muted}>Mantenha o texto legível e evite sombras.</Text>
      </View>
      <View style={styles.camera}>
        <CameraView ref={ref} style={StyleSheet.absoluteFill} facing="back" mode="picture"
          onCameraReady={() => setReady(true)} onMountError={() => {
            setReady(false);
            setError("A câmera está indisponível. Volte e abra a captura novamente.");
          }} />
        <View pointerEvents="none" style={styles.guide} />
      </View>
      <View style={ui.content}>
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <Button label={taking ? "Capturando..." : "Tirar foto"} disabled={!ready || taking} onPress={() => void takePicture()} />
        <Button label="Voltar" secondary onPress={onBack} disabled={taking} />
      </View>
    </View>
  );
}

function ReviewShot({ shot, user, delivery, onBack, onRetake, onComplete }: {
  shot: Shot; user: User; delivery: Delivery; onBack: () => void; onRetake: () => void; onComplete: () => void;
}) {
  const [receiver, setReceiver] = useState("");
  const [ocrStatus, setOcrStatus] = useState("Lendo o canhoto... Você já pode preencher o nome à mão.");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retrySameProof, setRetrySameProof] = useState(false);
  const edited = useRef(false);
  const inFlight = useRef(false);
  const prepared = useRef<Awaited<ReturnType<typeof preparePhoto>> | null>(null);
  const attempt = useRef<{ receiver: string; key: string } | null>(null);

  useEffect(() => {
    let active = true;
    void readReceiver(shot.uri).then(suggestion => {
      if (!active) return;
      if (suggestion && !edited.current && !inFlight.current) {
        setReceiver(suggestion);
        setOcrStatus("Nome sugerido pela leitura. Confira antes de enviar.");
      } else {
        setOcrStatus(suggestion ? "Confira o nome preenchido antes de enviar." : "Nome não identificado. Preencha o campo manualmente.");
      }
    }).catch(() => { if (active) setOcrStatus("Leitura indisponível. Preencha o campo manualmente."); });
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!inFlight.current) onBack();
      return true;
    });
    return () => {
      active = false;
      back.remove();
    };
  }, [shot.uri, onBack]);

  useEffect(() => () => { if (prepared.current) discardPhoto(prepared.current.uri); }, []);

  async function submit() {
    const name = receiver.trim();
    if (inFlight.current || !name) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      prepared.current ??= await preparePhoto(shot.uri, shot.width, shot.height);
    } catch (cause: unknown) {
      setError(cause instanceof Error && cause.message.startsWith("A foto ainda") ? cause.message : "Não foi possível preparar a foto. Tire outra foto.");
      setBusy(false);
      inFlight.current = false;
      return;
    }
    try {
      attempt.current = proofAttempt(attempt.current, name, randomUUID);
      await sendProof(user, { deliveryId: delivery.id, photo: prepared.current.blob, capturedAt: shot.capturedAt, ...attempt.current });
      onComplete();
    } catch (cause: unknown) {
      if (cause instanceof ApiError) setRetrySameProof(cause.retrySameProof);
      setError(messageFor(cause));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <ScrollView style={ui.fill} contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={ui.title}>Conferir comprovante</Text>
      <View style={ui.card}>
        <Image source={{ uri: shot.uri }} style={styles.preview} resizeMode="contain" accessibilityLabel="Foto do canhoto a enviar" />
        <Text style={ui.muted}>{ocrStatus}</Text>
        <Field label="Nome do recebedor" maxLength={200} autoCapitalize="words" value={receiver} editable={!busy && !retrySameProof}
          onChangeText={value => { edited.current = true; setReceiver(value); }} />
        <Text style={ui.muted}>Capturado em {new Date(shot.capturedAt).toLocaleString("pt-BR")}</Text>
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <Button label={busy ? "Enviando..." : retrySameProof ? "Tentar novamente" : "Enviar comprovante"} disabled={busy || !receiver.trim()} onPress={() => void submit()} />
        <Button label="Tirar outra foto" secondary disabled={busy || retrySameProof} onPress={onRetake} />
        <Button label="Voltar" secondary disabled={busy} onPress={onBack} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  camera: { flex: 1, minHeight: 200, backgroundColor: colors.navy, alignItems: "center", justifyContent: "center" },
  guide: { width: "88%", height: "54%", borderWidth: 2, borderColor: colors.white, borderRadius: 15 },
  preview: { width: "100%", height: 230, backgroundColor: colors.bg, borderRadius: 8 },
});
