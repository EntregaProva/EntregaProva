import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { releaseCanvas } from "../imageCompression.ts";
import { fullImage, resizeCrop, type CropHandle, type Rect } from "../proofCrop.ts";

const handles: Array<{ direction: CropHandle; label: string }> = [
  { direction: "nw", label: "Canto superior esquerdo" },
  { direction: "n", label: "Borda superior" },
  { direction: "ne", label: "Canto superior direito" },
  { direction: "w", label: "Borda esquerda" },
  { direction: "e", label: "Borda direita" },
  { direction: "sw", label: "Canto inferior esquerdo" },
  { direction: "s", label: "Borda inferior" },
  { direction: "se", label: "Canto inferior direito" },
];

export default function ProofCropEditor({ source, crop, change }: {
  source: HTMLCanvasElement; crop: Rect; change: (crop: Rect) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ pointer: number; x: number; y: number; crop: Rect } | null>(null);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const scale = Math.min(1, 960 / Math.max(source.width, source.height));
    element.width = Math.max(1, Math.round(source.width * scale));
    element.height = Math.max(1, Math.round(source.height * scale));
    element.getContext("2d")?.drawImage(source, 0, 0, element.width, element.height);
    return () => releaseCanvas(element);
  }, [source]);

  function move(event: PointerEvent<HTMLButtonElement>, direction: CropHandle) {
    const start = drag.current;
    const area = canvas.current?.getBoundingClientRect();
    if (!area?.width || !area.height || start?.pointer !== event.pointerId) return;
    change(resizeCrop(start.crop, direction, (event.clientX - start.x) / area.width, (event.clientY - start.y) / area.height));
  }

  function moveByKey(event: KeyboardEvent<HTMLButtonElement>, direction: CropHandle) {
    const step = event.shiftKey ? 0.05 : 0.01;
    const keys: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
    };
    const delta = keys[event.key];
    if (!delta) return;
    event.preventDefault();
    change(resizeCrop(crop, direction, ...delta));
  }

  return (
    <>
      <p className="hint">Arraste as bordas ou os cantos. No teclado, selecione um controle e use as setas.</p>
      <div className="proof-crop-editor" style={{ maxWidth: Math.max(180, Math.ceil(480 * source.width / source.height)) }}>
        <canvas ref={canvas} aria-label="Foto original com a moldura do recorte" role="img" />
        <div className="proof-crop-frame" style={{
          left: crop.x * 100 + "%", top: crop.y * 100 + "%", width: crop.width * 100 + "%", height: crop.height * 100 + "%",
        }}>
          {handles.map(({ direction, label }) => (
            <button
              key={direction}
              type="button"
              className={"proof-crop-handle proof-crop-handle-" + direction}
              aria-label={label}
              onPointerDown={(event) => {
                if (!event.isPrimary || event.button !== 0) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, crop };
              }}
              onPointerMove={(event) => move(event, direction)}
              onLostPointerCapture={() => { drag.current = null; }}
              onKeyDown={(event) => moveByKey(event, direction)}
            />
          ))}
        </div>
      </div>
      <button type="button" className="button" onClick={() => change(fullImage)}>Usar foto inteira</button>
    </>
  );
}
