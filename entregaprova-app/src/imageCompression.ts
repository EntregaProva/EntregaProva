import { MAX_PROOF_BYTES } from "./config.ts";
import type { Rect } from "./proofCrop.ts";

const MAX_EDGE = 1280;
const SOURCE_EDGE = 2560;

export function releaseCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}

export function proofCanvas(source: CanvasImageSource, width: number, height: number, clockwise = false) {
  const scale = Math.min(1, SOURCE_EDGE / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = clockwise ? h : w;
  canvas.height = clockwise ? w : h;
  try {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Seu navegador não conseguiu preparar a foto.");
    if (clockwise) context.setTransform(0, 1, -1, 0, h, 0);
    context.drawImage(source, 0, 0, w, h);
    return canvas;
  } catch (error) {
    releaseCanvas(canvas);
    throw error;
  }
}

export async function decodeProofImage(file: Blob): Promise<HTMLCanvasElement> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
    if (bitmap) {
      try {
        return proofCanvas(bitmap, bitmap.width, bitmap.height);
      } finally {
        bitmap.close();
      }
    }
  }

  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("Não foi possível abrir esta imagem. Tente outra foto em JPG ou PNG."));
      image.src = url;
    });
    return proofCanvas(image, image.naturalWidth, image.naturalHeight);
  } finally {
    image.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}

function canvasBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Não foi possível preparar a foto."));
    }, "image/jpeg", quality);
  });
}

export function proofQuality(source: CanvasImageSource, crop: Rect): string | undefined {
  if (Math.min(crop.width, crop.height) < 240) return "A foto tem pouca resolução. Confira se todos os dados estão legíveis.";
  const sample = document.createElement("canvas");
  sample.width = 32;
  sample.height = 32;
  try {
    const context = sample.getContext("2d", { willReadFrequently: true });
    if (!context) return;
    context.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, 32, 32);
    const pixels = context.getImageData(0, 0, 32, 32).data;
    let total = 0;
    let variation = 0;
    let previous = 0;
    for (let index = 0; index < pixels.length; index += 4) {
      const value = .2126 * pixels[index] + .7152 * pixels[index + 1] + .0722 * pixels[index + 2];
      total += value;
      if (index % 128) variation += Math.abs(value - previous);
      previous = value;
    }
    if (total / 1024 < 55) return "A foto está escura. Procure mais luz e confira se o canhoto está legível.";
    if (variation / 992 < 4) return "O texto pode estar borrado ou com pouco contraste. Confira a foto antes de enviar.";
  } catch {
    // A análise é assistiva e não impede o envio quando o navegador não oferece amostragem.
  } finally {
    releaseCanvas(sample);
  }
}

/** Recorta e redimensiona no navegador, produzindo JPEG com até 300.000 bytes. */
export async function compressProofCrop(
  source: CanvasImageSource, crop: Rect, file: { name: string; lastModified: number },
): Promise<File> {
  const canvas = document.createElement("canvas");
  let scale = Math.min(1, MAX_EDGE / Math.max(crop.width, crop.height));
  try {
    while (true) {
      canvas.width = Math.max(1, Math.round(crop.width * scale));
      canvas.height = Math.max(1, Math.round(crop.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Seu navegador não conseguiu preparar a foto.");
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);

      for (const quality of [0.84, 0.74, 0.64, 0.54, 0.44, 0.36]) {
        const blob = await canvasBlob(canvas, quality);
        if (blob.size > 0 && blob.size <= MAX_PROOF_BYTES && blob.type === "image/jpeg") {
          const name = file.name.replace(/\.[^.]+$/, "") || "comprovante";
          return new File([blob], name + ".jpg", { type: "image/jpeg", lastModified: file.lastModified });
        }
      }
      if (Math.max(canvas.width, canvas.height) < 320) break;
      scale *= 0.88;
    }
    throw new Error("Não foi possível reduzir a foto para até 300.000 bytes. Tire uma nova foto com menos detalhes.");
  } finally {
    releaseCanvas(canvas);
  }
}
