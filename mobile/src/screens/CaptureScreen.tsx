import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, BackHandler, Image, Linking, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { launchImageLibraryAsync } from "expo-image-picker";
import { randomUUID } from "expo-crypto";
import type { User } from "@firebase/auth";
import { messageFor, sendProof, sendStandaloneProof, type Delivery } from "../api";
import { ApiError, proofAttempt } from "../delivery-contract";
import { discardPhoto, preparePhoto, readReceipt } from "../photo";
import { captureDate, captureDateLabel, documentFields, standaloneAttempt, type StandaloneFields } from "../standalone-receipt";
import { Button, ErrorBox, Field, Loading, useUi } from "../ui";
import { useProofFeedback } from "../use-proof-feedback";
import {
  clearDraft, keepPrepared, preparedDraft, readDraft, saveDraft, saveShot,
  type CaptureScope, type Draft, type Shot,
} from "../capture-drafts";

type CaptureProps = {
  user: User;
  tenantId: string;
  delivery?: Delivery;
  onBack: () => void;
  onComplete: (created?: Delivery) => void;
};

export default function CaptureScreen({ user, tenantId, delivery, onBack, onComplete }: CaptureProps) {
  const { ui } = useUi();
  const [scope] = useState<CaptureScope>(() => ({ uid: user.uid, tenantId }));
  const id = delivery?.id;
  const [draft, setDraft] = useState(() => {
    try { return readDraft(scope, id); } catch { return null; }
  });
  const [error, setError] = useState("");
  const feedback = useProofFeedback();
  const retake = useCallback(() => {
    try { clearDraft(scope, id); setDraft(null); }
    catch {
      setError("Não foi possível substituir a foto guardada neste aparelho.");
      feedback("error");
    }
  }, [feedback, id, scope]);

  if (Platform.OS === "web") {
    return <View style={ui.center}><Text style={ui.heading}>Capturar comprovante</Text>
      <Text style={ui.muted}>Use o aplicativo no celular ou capture no portal.</Text>
      <Button label="Voltar" secondary onPress={onBack} /></View>;
  }
  if (draft) {
    return <ReviewShot key={draft.shot.uri} scope={scope} draft={draft} user={user} tenantId={tenantId} delivery={delivery}
      onBack={onBack} onRetake={retake} onComplete={onComplete} captureError={error} />;
  }
  return <TakePicture onBack={onBack} allowScan={!id} captureError={error}
    onPicture={(shot, document) => {
      setError("");
      try {
        const stored = saveShot(scope, id, shot);
        const data = { shot: stored, document, receiver: "", recipient: "", date: captureDateLabel(new Date(shot.capturedAt)), pending: false };
        saveDraft(scope, id, data);
        setDraft(data);
        feedback("captured");
      } catch (cause: unknown) {
        setError(cause instanceof Error && cause.message === "A foto deve ter até 25 MB." ? cause.message :
          "Não foi possível guardar a foto neste aparelho. Verifique o espaço e tente novamente.");
        feedback("error");
      } finally {
        discardPhoto(shot.uri);
      }
    }} />;
}

function TakePicture({ onBack, onPicture, allowScan, captureError }: {
  onBack: () => void; onPicture: (shot: Shot, document: string) => void; allowScan: boolean;
  captureError: string;
}) {
  const { ui, colors } = useUi();
  const feedback = useProofFeedback();
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const ref = useRef<CameraView>(null);
  const cameraSignaled = useRef(false);
  const [ready, setReady] = useState(false);
  const [taking, setTaking] = useState(false);
  const [error, setError] = useState("");
  const [scan, setScan] = useState(false);
  const [document, setDocument] = useState("");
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
        if (active.current) {
          setError("Não foi possível conferir a permissão da câmera.");
          feedback("error");
        }
      });
    });
    return () => subscription.remove();
  }, [feedback, getPermission, permission]);

  useEffect(() => {
    const handler = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!inFlight.current) onBack();
      return true;
    });
    return () => handler.remove();
  }, [onBack]);

  async function openCameraPermission() {
    try {
      if (permission?.canAskAgain) {
        const result = await requestPermission();
        if (active.current && !result.granted) feedback("error");
      } else {
        await Linking.openSettings();
      }
    } catch {
      if (!active.current) return;
      setError("Não foi possível abrir as permissões da câmera.");
      feedback("error");
    }
  }

  async function takePicture() {
    if (!ref.current || !ready || inFlight.current) return;
    inFlight.current = true;
    setTaking(true);
    setError("");
    const capturedAt = new Date().toISOString();
    try {
      const photo = await ref.current.takePictureAsync({ quality: 0.95 });
      if (!photo) throw new Error("Foto indisponível.");
      if (active.current) onPicture({ ...photo, capturedAt }, document);
      else discardPhoto(photo.uri);
    } catch {
      if (active.current) {
        setError("Não foi possível tirar a foto. Tente novamente.");
        feedback("error");
      }
    } finally {
      inFlight.current = false;
      if (active.current) setTaking(false);
    }
  }

  async function pickPicture() {
    if (inFlight.current) return;
    inFlight.current = true;
    setTaking(true);
    setError("");
    try {
      const picked = await launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
      const asset = picked.canceled ? undefined : picked.assets[0];
      if (!asset || !active.current) return;
      onPicture({ uri: asset.uri, width: asset.width, height: asset.height, capturedAt: new Date().toISOString() }, document);
    } catch {
      if (active.current) {
        setError("Não foi possível abrir a galeria. Tente novamente.");
        feedback("error");
      }
    } finally {
      inFlight.current = false;
      if (active.current) setTaking(false);
    }
  }

  const gallery = <Button label="Escolher da galeria" onPress={() => void pickPicture()} secondary disabled={taking} />;
  const guidance = error || captureError;
  if (!permission) return <Loading label="Verificando acesso à câmera..." />;
  if (!permission.granted) {
    return (
      <ScrollView style={ui.fill} contentContainerStyle={[ui.content, styles.permission]}>
        <Text accessibilityRole="header" style={ui.heading}>Acesso à câmera</Text>
        <Text style={ui.muted}>Permita que o EntregaProva fotografe o canhoto.</Text>
        {guidance ? <ErrorBox>{guidance}</ErrorBox> : null}
        <Button label={permission.canAskAgain ? "Permitir acesso" : "Abrir configurações"}
          onPress={() => void openCameraPermission()} />
        {gallery}
        <Button label="Voltar" secondary onPress={onBack} />
      </ScrollView>
    );
  }

  return (
    <ScrollView style={ui.fill} contentContainerStyle={styles.captureContent}>
      <View style={[ui.content, { paddingVertical: 12 }]}>
        <Text accessibilityRole="header" style={ui.heading}>Enquadre o canhoto</Text>
        <Text style={ui.muted}>Mantenha o texto legível e evite sombras.</Text>
      </View>
      <View style={[styles.camera, { backgroundColor: colors.camera }]}>
        <CameraView ref={ref} style={StyleSheet.absoluteFill} facing="back" mode="picture"
          barcodeScannerSettings={{ barcodeTypes: ["code128", "qr"] }}
          onBarcodeScanned={scan ? ({ data }) => {
            const key = /(?:^|[^0-9])([0-9]{44})(?![0-9])/.exec(data)?.[1];
            if (!key) return;
            setDocument(key);
            setScan(false);
            feedback("scan");
          } : undefined}
          onCameraReady={() => {
            setReady(true);
            if (cameraSignaled.current) return;
            cameraSignaled.current = true;
            feedback("camera");
          }} onMountError={() => {
            cameraSignaled.current = false;
            setReady(false);
            setError("A câmera está indisponível. Volte e abra a captura novamente.");
            feedback("error");
          }} />
        <View pointerEvents="none" style={[styles.guide, { borderColor: colors.guide }]} />
      </View>
      <View style={ui.content}>
        {guidance ? <ErrorBox>{guidance}</ErrorBox> : null}
        {document ? <Text style={ui.text} accessibilityLiveRegion="polite">Chave da NF-e encontrada. Agora fotografe o canhoto.</Text> : null}
        {scan && <Text style={ui.muted} accessibilityLiveRegion="polite">Aponte para o código de barras ou QR da NF-e.</Text>}
        <Button label={taking ? "Capturando..." : "Tirar foto"} disabled={!ready || taking} onPress={() => void takePicture()} />
        {gallery}
        {allowScan && <Button label={scan ? "Cancelar leitura da chave" : "Ler chave da NF-e"} disabled={!ready || taking}
          onPress={() => setScan(current => !current)} secondary />}
        <Button label="Voltar" secondary onPress={onBack} disabled={taking} />
      </View>
    </ScrollView>
  );
}

function ReviewShot({ scope, draft, user, delivery, onBack, onRetake, onComplete, captureError }: CaptureProps & {
  scope: CaptureScope; draft: Draft; onRetake: () => void; captureError: string;
}) {
  const { ui, colors } = useUi();
  const feedback = useProofFeedback();
  const { shot } = draft;
  const id = delivery?.id;
  const [receiver, setReceiver] = useState(draft.receiver);
  const [document, setDocument] = useState(draft.document);
  const [recipient, setRecipient] = useState(draft.recipient);
  const [date, setDate] = useState(draft.date);
  const [ocrStatus, setOcrStatus] = useState("Lendo o canhoto... Você já pode preencher os campos.");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(draft.lastError ?? "");
  const [retrySameProof, setRetrySameProof] = useState(draft.pending);
  const edited = useRef({ receiver: Boolean(draft.receiver), document: Boolean(draft.document) });
  const inFlight = useRef(false);
  const attempt = useRef(draft.linkedAttempt ?? null);
  const newAttempt = useRef<(StandaloneFields & { key: string }) | null>(draft.standaloneAttempt ?? null);
  const confirmed = useRef(false);
  const snapshot = (pending: boolean): Draft => ({
    shot, receiver, document, recipient, date, pending,
    linkedAttempt: attempt.current ?? undefined,
    standaloneAttempt: newAttempt.current ?? undefined,
  });

  useEffect(() => {
    let current = true;
    queueMicrotask(() => {
      if (!current || confirmed.current) return;
      try {
        saveDraft(scope, id, {
          shot, receiver, document, recipient, date, pending: retrySameProof,
          linkedAttempt: attempt.current ?? undefined, standaloneAttempt: newAttempt.current ?? undefined,
        });
      } catch { setError("Não foi possível atualizar o rascunho guardado."); }
    });
    return () => { current = false; };
  }, [scope, id, shot, receiver, document, recipient, date, retrySameProof]);

  useEffect(() => {
    let active = true;
    void readReceipt(shot.uri).then(suggestion => {
      if (!active) return;
      if (!inFlight.current && !newAttempt.current && !attempt.current) {
        if (suggestion.receiver && !edited.current.receiver) setReceiver(suggestion.receiver);
        if (!delivery && suggestion.document && !edited.current.document) setDocument(suggestion.document);
      }
      const found = suggestion.receiver || (!delivery && suggestion.document);
      setOcrStatus(found ? "Confira os dados lidos antes de enviar." : "Preencha os campos manualmente.");
    }).catch(() => { if (active) setOcrStatus("Leitura indisponível. Preencha os campos manualmente."); });
    return () => { active = false; };
  }, [shot.uri, delivery]);

  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!inFlight.current) onBack();
      return true;
    });
    return () => back.remove();
  }, [onBack]);

  async function submit() {
    const name = receiver.trim();
    const capturedAt = delivery ? shot.capturedAt : captureDate(date, shot.capturedAt);
    if (inFlight.current || !name || (!delivery && !document.trim())) return;
    if (!capturedAt) { setError("Use uma data e hora válidas no formato DD/MM/AAAA HH:mm."); return; }
    inFlight.current = true;
    setBusy(true);
    setError("");
    let photo: Blob;
    try {
      const saved = preparedDraft(scope, id);
      if (saved) photo = saved;
      else {
        const prepared = await preparePhoto(shot.uri, shot.width, shot.height);
        try { keepPrepared(scope, id, prepared.uri); }
        finally { discardPhoto(prepared.uri); }
        const retained = preparedDraft(scope, id);
        if (!retained) throw new Error("Falha ao salvar a foto de envio");
        photo = retained;
      }
    } catch (cause: unknown) {
      setError(cause instanceof Error && cause.message.startsWith("A foto ainda") ? cause.message : "Não foi possível preparar a foto. Tire outra foto.");
      feedback("error");
      setBusy(false);
      inFlight.current = false;
      return;
    }
    try {
      let created: Delivery | undefined;
      if (delivery) {
        attempt.current = proofAttempt(attempt.current, name, randomUUID);
        saveDraft(scope, id, snapshot(true));
        await sendProof(user, { deliveryId: delivery.id, photo, capturedAt, ...attempt.current });
      } else {
        newAttempt.current = standaloneAttempt(newAttempt.current, {
          receiver: name, capturedAt, document: document.trim(), recipient: recipient.trim(),
        }, randomUUID);
        saveDraft(scope, id, snapshot(true));
        const result = await sendStandaloneProof(user, { ...newAttempt.current, photo });
        const fields = documentFields(newAttempt.current.document);
        const key = fields.chaveNFe ?? "";
        created = { ...result, chaveNFe: key, numeroNF: key ? String(Number(key.slice(25, 34))) : null,
          identificacaoDocumento: fields.identificacaoDocumento, destinatario: newAttempt.current.recipient,
          criadoEm: new Date().toISOString() };
      }
      clearDraft(scope, id);
      confirmed.current = true;
      feedback("sent");
      onComplete(created);
    } catch (cause: unknown) {
      const retry = !(cause instanceof ApiError) || cause.retrySameProof;
      if (!retry) {
        try { saveDraft(scope, id, snapshot(false)); }
        catch { setError("Não foi possível atualizar o rascunho guardado."); }
      }
      setRetrySameProof(retry);
      setError(retry ? "O canhoto ficou guardado. Volte ao painel para o aplicativo tentar enviar quando a conexão voltar." : messageFor(cause));
      if (!retry) feedback("error");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return (
    <ScrollView style={ui.fill} contentContainerStyle={ui.content} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={ui.title}>Conferir comprovante</Text>
      <View style={ui.card}>
        <Image source={{ uri: shot.uri }} style={[styles.preview, { backgroundColor: colors.background }]} resizeMode="contain" accessibilityLabel="Foto do canhoto a enviar" />
        <Text style={ui.muted}>{ocrStatus}</Text>
        <Field label="Nome do recebedor" maxLength={200} autoCapitalize="words" value={receiver} editable={!busy && !retrySameProof}
          onChangeText={value => { edited.current.receiver = true; setReceiver(value); }} />
        {delivery ? <Text style={ui.muted}>Capturado em {new Date(shot.capturedAt).toLocaleString("pt-BR")}</Text> : (
          <>
            <Field label="Número da NF-e, chave ou identificação" maxLength={200} value={document} editable={!busy && !retrySameProof}
              onChangeText={value => { edited.current.document = true; setDocument(value); }} />
            <Field label="Destinatário (opcional)" maxLength={200} value={recipient} editable={!busy && !retrySameProof} onChangeText={setRecipient} />
            <Field label="Data e hora da captura" placeholder="DD/MM/AAAA HH:mm" maxLength={16} value={date}
              editable={!busy && !retrySameProof} onChangeText={setDate} />
          </>
        )}
        {error || captureError ? <ErrorBox>{error || captureError}</ErrorBox> : null}
        <Button label={busy ? "Enviando..." : retrySameProof ? "Tentar novamente" : "Enviar comprovante"}
          disabled={busy || !receiver.trim() || (!delivery && !document.trim())} onPress={() => void submit()} />
        <Button label="Tirar outra foto" secondary disabled={busy || retrySameProof} onPress={onRetake} />
        <Button label="Voltar" secondary disabled={busy} onPress={onBack} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  captureContent: { flexGrow: 1 },
  permission: { flexGrow: 1, justifyContent: "center" },
  camera: { flex: 1, minHeight: 200, alignItems: "center", justifyContent: "center" },
  guide: { width: "88%", height: "54%", borderWidth: 2, borderRadius: 15 },
  preview: { width: "100%", height: 230, borderRadius: 8 },
});
