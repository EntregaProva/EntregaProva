import { useEffect, useRef, useState, useId, type ChangeEvent } from "react";
import { MAX_PHOTO_MB } from "../config.ts";
import { compressProofCrop } from "../imageCompression.ts";
import { cropFromCover, fullImage, type Rect } from "../proofCrop.ts";
import StateMessage from "./StateMessage.tsx";

interface Shot {
  source: HTMLCanvasElement | HTMLImageElement;
  width: number;
  height: number;
  name: string;
  lastModified: number;
}

const cameraErrors: Record<string, string> = {
  NotAllowedError: "O acesso à câmera foi negado. Libere a câmera nas permissões do site ou use um arquivo.",
  NotFoundError: "Nenhuma câmera foi encontrada. Escolha uma imagem ou use a câmera do telefone pelo seletor.",
  NotReadableError: "A câmera está indisponível ou em uso por outro aplicativo. Feche-o e tente novamente.",
};

function stopStream(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

export default function ProofPhotoCapture({ disabled, onChange }: {
  disabled: boolean;
  onChange: (proof: { file: File; capturedAt: string } | null) => void;
}) {
  const titleId = useId();
  const video = useRef<HTMLVideoElement>(null);
  const guide = useRef<HTMLDivElement>(null);
  const cameraFile = useRef<HTMLInputElement>(null);
  const galleryFile = useRef<HTMLInputElement>(null);
  const activeStream = useRef<MediaStream | null>(null);
  const operation = useRef(0);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [opening, setOpening] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [shot, setShot] = useState<Shot | null>(null);
  const [crop, setCrop] = useState<Rect>(fullImage);
  const [result, setResult] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => () => {
    operation.current += 1;
    stopStream(activeStream.current);
  }, []);

  useEffect(() => {
    const element = video.current;
    if (!element || !stream) return;
    element.srcObject = stream;
    void element.play().catch(() => {
      if (activeStream.current === stream && element.paused) {
        setError("A prévia da câmera não abriu. Tente novamente ou use o seletor de imagem.");
      }
    });
    return () => { element.srcObject = null; };
  }, [stream]);

  useEffect(() => {
    if (!result) return;
    const url = URL.createObjectURL(result);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [result]);

  function closeCamera() {
    stopStream(activeStream.current);
    activeStream.current = null;
    setStream(null);
    setReady(false);
    setOpening(false);
  }

  function resetPhoto() {
    setShot(null);
    setResult(null);
    setPreviewUrl("");
    setConfirmed(false);
    onChange(null);
  }

  async function openCamera() {
    const token = ++operation.current;
    closeCamera();
    resetPhoto();
    setError("");
    if (!window.isSecureContext) {
      setError("A câmera ao vivo precisa de HTTPS. Abra o site pelo endereço seguro ou use o seletor de imagem.");
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Este navegador não oferece câmera ao vivo. Use o seletor de imagem ou abra no Safari ou Chrome atualizado.");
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
      setStream(camera);
    } catch (cause) {
      if (token === operation.current) {
        const reason = cause instanceof Error ? cameraErrors[cause.name] : undefined;
        setError(reason ?? "Não foi possível abrir a câmera. Use o seletor de imagem.");
      }
    } finally {
      if (token === operation.current) setOpening(false);
    }
  }

  function takePhoto() {
    const frame = video.current;
    if (!frame || !guide.current || !frame.videoWidth || !frame.videoHeight) return;
    const canvas = document.createElement("canvas");
    canvas.width = frame.videoWidth;
    canvas.height = frame.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      setError("Seu navegador não conseguiu capturar a foto. Use o seletor de imagem.");
      return;
    }
    const { width, height } = canvas;
    const bounds = cropFromCover(frame.getBoundingClientRect(), guide.current.getBoundingClientRect(), { width, height });
    try {
      context.drawImage(frame, 0, 0);
      setShot({ source: canvas, width, height, name: "canhoto.jpg", lastModified: Date.now() });
      setCrop(bounds);
      setError("");
      closeCamera();
    } catch {
      setError("Não foi possível capturar este quadro. Tente novamente ou use o seletor de imagem.");
    }
  }

  async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    const token = ++operation.current;
    closeCamera();
    resetPhoto();
    setError("");
    if (!file.size || file.size > MAX_PHOTO_MB * 1024 * 1024 || (file.type && !file.type.startsWith("image/"))) {
      setError(`Escolha uma imagem de até ${MAX_PHOTO_MB} MB.`);
      return;
    }
    setBusy(true);
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("Imagem inválida"));
        image.src = url;
      });
      if (token !== operation.current) return;
      setShot({ source: image, width: image.naturalWidth, height: image.naturalHeight, name: file.name, lastModified: Date.now() });
      setCrop(fullImage);
    } catch {
      if (token === operation.current) setError("Não foi possível abrir esta imagem. Tente outra foto em JPG ou PNG.");
    } finally {
      URL.revokeObjectURL(url);
      if (token === operation.current) setBusy(false);
    }
  }

  async function preview() {
    if (!shot) return;
    const token = ++operation.current;
    setBusy(true);
    setError("");
    try {
      const file = await compressProofCrop(shot.source, {
        x: crop.x * shot.width, y: crop.y * shot.height,
        width: crop.width * shot.width, height: crop.height * shot.height,
      }, shot);
      if (token === operation.current) setResult(file);
    } catch (cause) {
      if (token === operation.current) setError(cause instanceof Error ? cause.message : "Não foi possível preparar o recorte.");
    } finally {
      if (token === operation.current) setBusy(false);
    }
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
          <button type="button" className="button primary" disabled={!ready || locked} onClick={takePhoto}>Tirar foto</button>
        </>
      )}
      {(stream || opening) ? (
        <button type="button" className="button" onClick={() => { ++operation.current; closeCamera(); }}>Fechar câmera</button>
      ) : (
        <div className="proof-actions">
          <button type="button" className="button" disabled={locked} onClick={() => void openCamera()}>
            {shot ? "Tirar outra foto" : "Abrir câmera"}
          </button>
          <button type="button" className="button" disabled={locked} onClick={() => cameraFile.current?.click()}>Câmera do telefone</button>
          <button type="button" className="button" disabled={locked} onClick={() => galleryFile.current?.click()}>Escolher arquivo</button>
        </div>
      )}
      {shot && !result && (
        <CropEditor shot={shot} crop={crop} change={setCrop} disabled={locked} />
      )}
      {busy && <StateMessage kind="loading" message="Preparando a foto…" />}
      {shot && !result && (
        <button type="button" className="button primary" disabled={locked} onClick={() => void preview()}>Revisar recorte</button>
      )}
      {shot && result && (
        <>
          {previewUrl && <img src={previewUrl} alt="Prévia do canhoto recortado" className="proof-preview" />}
          <div className="proof-actions">
            {!confirmed && <button type="button" className="button primary" disabled={locked} onClick={() => {
              setConfirmed(true);
              onChange({ file: result, capturedAt: new Date(shot.lastModified).toISOString() });
            }}>Confirmar foto</button>}
            <button type="button" className="button" disabled={locked} onClick={() => {
              setResult(null);
              setPreviewUrl("");
              setConfirmed(false);
              onChange(null);
            }}>Ajustar recorte</button>
          </div>
          {confirmed && <p className="hint" role="status">Foto confirmada. Confira os dados e envie o comprovante.</p>}
        </>
      )}
    </section>
  );
}

function CropEditor({ shot, crop, change, disabled }: {
  shot: Shot; crop: Rect; change: (crop: Rect) => void; disabled: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const scale = Math.min(1, 960 / Math.max(shot.width, shot.height));
    element.width = Math.max(1, Math.round(shot.width * scale));
    element.height = Math.max(1, Math.round(shot.height * scale));
    element.getContext("2d")?.drawImage(shot.source, 0, 0, element.width, element.height);
  }, [shot]);
  const right = crop.x + crop.width;
  const bottom = crop.y + crop.height;
  const minEdge = 0.01;
  const controls = [
    { label: "Esquerda", value: crop.x, min: 0, max: right - minEdge, update: (x: number) => ({ ...crop, x, width: right - x }) },
    { label: "Direita", value: right, min: crop.x + minEdge, max: 1, update: (x: number) => ({ ...crop, width: x - crop.x }) },
    { label: "Topo", value: crop.y, min: 0, max: bottom - minEdge, update: (y: number) => ({ ...crop, y, height: bottom - y }) },
    { label: "Base", value: bottom, min: crop.y + minEdge, max: 1, update: (y: number) => ({ ...crop, height: y - crop.y }) },
  ];
  return (
    <>
      <p className="hint">Mova as bordas até enquadrar apenas o canhoto.</p>
      <div className="proof-crop-editor" style={{ maxWidth: Math.ceil(420 * shot.width / shot.height) }}>
        <canvas ref={canvas} aria-label="Foto original com a moldura do recorte" role="img" />
        <div className="proof-crop-frame" aria-hidden="true" style={{
          left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.width * 100}%`, height: `${crop.height * 100}%`,
        }} />
      </div>
      <fieldset className="proof-crop-controls" disabled={disabled}>
        <legend>Bordas do recorte</legend>
        {controls.map(({ label, value, min, max, update }) => (
          <label key={label}>{label}
            <input type="range" min={min} max={max} step="any" value={value}
              onChange={(event) => change(update(event.currentTarget.valueAsNumber))} />
          </label>
        ))}
        <button type="button" className="button" onClick={() => change(fullImage)}>Usar foto inteira</button>
      </fieldset>
    </>
  );
}
