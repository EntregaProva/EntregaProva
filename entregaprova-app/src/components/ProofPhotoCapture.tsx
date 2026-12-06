import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { compressProofCrop, decodeProofImage, proofCanvas, proofQuality, releaseCanvas } from "../imageCompression.ts";
import { cropFromCover, fullImage, rotateCrop, type Rect } from "../proofCrop.ts";
import { validarFotoOriginal } from "../validation.ts";
import { signalFeedback } from "../accessibility.ts";
import ProofCropEditor from "./ProofCropEditor.tsx";
import StateMessage from "./StateMessage.tsx";

export interface CapturedPhoto {
  file: File;
  capturedAt: string;
}

const cameraErrors: Record<string, string> = {
  NotAllowedError: "O acesso à câmera foi negado. Libere a câmera nas permissões do site ou use um arquivo.",
  NotFoundError: "Nenhuma câmera foi encontrada. Use a câmera do telefone ou escolha um arquivo.",
  NotReadableError: "A câmera está indisponível ou em uso por outro aplicativo. Feche-o e tente novamente.",
};

function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

export default function ProofPhotoCapture({ disabled, initialPhoto, onChange, onBusyChange }: {
  disabled: boolean;
  initialPhoto?: CapturedPhoto | null;
  onChange: (proof: CapturedPhoto | null) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const titleId = useId();
  const video = useRef<HTMLVideoElement>(null);
  const guide = useRef<HTMLDivElement>(null);
  const cameraFile = useRef<HTMLInputElement>(null);
  const galleryFile = useRef<HTMLInputElement>(null);
  const activeStream = useRef<MediaStream | null>(null);
  const source = useRef<HTMLCanvasElement | null>(null);
  const operation = useRef(0);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [opening, setOpening] = useState(false);
  const [ready, setReady] = useState(false);
  const [torch, setTorch] = useState(false);
  const [torchReady, setTorchReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [warning, setWarning] = useState<string>();
  const [result, setResult] = useState<CapturedPhoto | null>(initialPhoto ?? null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [crop, setCrop] = useState<Rect>(fullImage);
  const [editing, setEditing] = useState<Rect | null>(null);

  useEffect(() => () => {
    operation.current += 1;
    stopStream(activeStream.current);
    if (source.current) releaseCanvas(source.current);
  }, []);

  useEffect(() => {
    onBusyChange?.(busy || opening || !!editing || !!stream);
    return () => onBusyChange?.(false);
  }, [busy, opening, editing, stream, onBusyChange]);

  useEffect(() => {
    const element = video.current;
    if (!element || !stream) return;
    element.srcObject = stream;
    void element.play().catch(() => {
      if (activeStream.current === stream && element.paused) {
        setError("A prévia da câmera não abriu. Tente novamente ou use um arquivo.");
      }
    });
    return () => { element.srcObject = null; };
  }, [stream]);

  useEffect(() => {
    if (!result) return;
    const url = URL.createObjectURL(result.file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [result]);

  function closeCamera() {
    stopStream(activeStream.current);
    activeStream.current = null;
    setStream(null);
    setReady(false);
    setOpening(false);
    setTorch(false);
    setTorchReady(false);
  }

  async function openCamera() {
    const token = ++operation.current;
    setError("");
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setError("Não foi possível abrir a câmera ao vivo. Abra o site em HTTPS ou use a câmera do telefone.");
      return;
    }
    setOpening(true);
    try {
      const camera = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      if (token !== operation.current) {
        stopStream(camera);
        return;
      }
      activeStream.current = camera;
      const capabilities = camera.getVideoTracks()[0]?.getCapabilities?.() as (MediaTrackCapabilities & { torch?: boolean }) | undefined;
      setTorchReady(capabilities?.torch === true);
      setStream(camera);
      signalFeedback("camera");
    } catch (cause) {
      if (token === operation.current) {
        setError((cause instanceof Error && cameraErrors[cause.name]) || "Não foi possível abrir a câmera. Use o seletor de imagem.");
        signalFeedback("error");
      }
    } finally {
      if (token === operation.current) setOpening(false);
    }
  }

  async function toggleTorch() {
    const current = activeStream.current;
    const track = current?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] });
      if (activeStream.current === current) setTorch(!torch);
    } catch {
      if (activeStream.current === current) setError("Não foi possível controlar a lanterna desta câmera.");
    }
  }

  async function prepare(
    load: () => HTMLCanvasElement | Promise<HTMLCanvasElement>,
    bounds: Rect, name: string, capturedAt: string,
  ) {
    const token = ++operation.current;
    setBusy(true);
    setError("");
    let canvas: HTMLCanvasElement | undefined;
    try {
      canvas = await load();
      if (token !== operation.current) return;
      const pixels = {
        x: bounds.x * canvas.width, y: bounds.y * canvas.height,
        width: bounds.width * canvas.width, height: bounds.height * canvas.height,
      };
      const warning = proofQuality(canvas, pixels);
      const file = await compressProofCrop(canvas, pixels, { name, lastModified: Date.parse(capturedAt) });
      if (token !== operation.current) return;
      if (source.current && source.current !== canvas) releaseCanvas(source.current);
      source.current = canvas;
      setCrop(bounds);
      setEditing(null);
      const proof = { file, capturedAt };
      setResult(proof);
      setWarning(warning);
      onChange(proof);
      signalFeedback("captured");
    } catch (cause) {
      if (token === operation.current) {
        setError(cause instanceof Error ? cause.message : "Não foi possível preparar a foto.");
        signalFeedback("error");
      }
    } finally {
      if (canvas && canvas !== source.current) releaseCanvas(canvas);
      if (token === operation.current) setBusy(false);
    }
  }

  function takePhoto() {
    const frame = video.current;
    if (!frame || !guide.current || !frame.videoWidth || !frame.videoHeight) return;
    const width = frame.videoWidth;
    const height = frame.videoHeight;
    const bounds = cropFromCover(frame.getBoundingClientRect(), guide.current.getBoundingClientRect(), { width, height });
    void prepare(() => proofCanvas(frame, width, height), bounds, "canhoto.jpg", new Date().toISOString());
    closeCamera();
  }

  function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    const issue = validarFotoOriginal(file);
    if (issue) {
      setError(issue);
      return;
    }
    void prepare(() => decodeProofImage(file), fullImage, file.name, new Date().toISOString());
  }

  async function adjust() {
    if (!result) return;
    const token = ++operation.current;
    setBusy(true);
    setError("");
    try {
      if (!source.current) {
        const restored = await decodeProofImage(result.file);
        if (token !== operation.current) {
          releaseCanvas(restored);
          return;
        }
        source.current = restored;
      }
      setEditing(crop);
    } catch {
      if (token === operation.current) setError("Não foi possível ajustar esta foto.");
    } finally {
      if (token === operation.current) setBusy(false);
    }
  }

  function rotate() {
    if (!result) return;
    void prepare(async () => {
      const original = source.current ?? await decodeProofImage(result.file);
      try {
        return proofCanvas(original, original.width, original.height, true);
      } finally {
        if (original !== source.current) releaseCanvas(original);
      }
    }, rotateCrop(crop), result.file.name, result.capturedAt);
  }

  const locked = disabled || busy;
  return (
    <section className="proof-capture" aria-labelledby={titleId}>
      <h2 id={titleId}>Foto do comprovante</h2>
      <input ref={cameraFile} type="file" accept="image/*" capture="environment" hidden onChange={choosePhoto} disabled={locked} />
      <input ref={galleryFile} type="file" accept="image/*" hidden onChange={choosePhoto} disabled={locked} />
      {error && <div className="alert error" role="alert">{error}</div>}
      {opening && <p className="hint" role="status">Aguardando acesso à câmera…</p>}
      {stream && (
        <>
          <p className="hint">Alinhe o canhoto inteiro dentro da moldura.</p>
          <div className="proof-camera-frame">
            <video ref={video} autoPlay muted playsInline onCanPlay={() => setReady(true)} />
            <div ref={guide} className="proof-crop-frame proof-camera-guide" aria-hidden="true" />
          </div>
          <div className="proof-actions">
            <button type="button" className="button primary" disabled={!ready || locked} onClick={takePhoto}>Tirar foto</button>
            {torchReady && <button type="button" className="button" aria-pressed={torch} onClick={() => void toggleTorch()}>Lanterna</button>}
          </div>
        </>
      )}
      {stream || opening ? (
        <button type="button" className="button" onClick={() => { ++operation.current; closeCamera(); }}>Fechar câmera</button>
      ) : !editing && (
        <div className="proof-actions">
          <button type="button" className="button" disabled={locked} onClick={() => void openCamera()}>
            {result ? "Tirar outra foto" : "Abrir câmera"}
          </button>
          <button type="button" className="button" disabled={locked} onClick={() => cameraFile.current?.click()}>Câmera do telefone</button>
          <button type="button" className="button" disabled={locked} onClick={() => galleryFile.current?.click()}>Escolher arquivo</button>
        </div>
      )}
      {busy && <StateMessage kind="loading" message="Preparando a foto…" />}
      {editing && source.current && result && (
        <>
          <ProofCropEditor source={source.current} crop={editing} change={setEditing} />
          <div className="proof-actions">
            <button type="button" className="button primary" disabled={locked} onClick={() => {
              const original = source.current;
              if (original) void prepare(() => original, editing, result.file.name, result.capturedAt);
            }}>Aplicar recorte</button>
            <button type="button" className="button" disabled={locked} onClick={() => setEditing(null)}>Cancelar ajuste</button>
          </div>
        </>
      )}
      {result && !editing && !stream && !opening && (
        <>
          {previewUrl && <img src={previewUrl} alt="Prévia do canhoto recortado" className="proof-preview" />}
          {warning && <p className="hint" role="status">{warning}</p>}
          <div className="proof-actions">
            <button type="button" className="button" disabled={locked} onClick={rotate}>Girar 90°</button>
            <button type="button" className="button" disabled={locked} onClick={() => void adjust()}>Ajustar recorte</button>
            <button type="button" className="button" disabled={locked} onClick={() => {
              if (source.current) releaseCanvas(source.current);
              source.current = null;
              setResult(null);
              setPreviewUrl("");
              setCrop(fullImage);
              onChange(null);
            }}>Remover foto</button>
          </div>
        </>
      )}
    </section>
  );
}
