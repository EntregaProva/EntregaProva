import type { Rect } from "./proofCrop.ts";

const MAX_EDGE = 1280;
const MAX_BYTES = 300_000;

function canvasBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Não foi possível preparar a foto."));
    }, "image/jpeg", quality);
  });
}

/** Recorta e redimensiona no navegador, produzindo JPEG com até 300.000 bytes. */
export async function compressProofCrop(
  source: CanvasImageSource, crop: Rect, file: { name: string; lastModified: number },
): Promise<File> {
  const canvas = document.createElement("canvas");
  let scale = Math.min(1, MAX_EDGE / Math.max(crop.width, crop.height));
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
      if (blob.size <= MAX_BYTES) {
        const name = file.name.replace(/\.[^.]+$/, "") || "comprovante";
        return new File([blob], `${name}.jpg`, { type: "image/jpeg", lastModified: file.lastModified });
      }
    }
    if (Math.max(canvas.width, canvas.height) < 320) break;
    scale *= 0.88;
  }
  throw new Error("Não foi possível reduzir a foto para até 300.000 bytes. Tire uma nova foto com menos detalhes.");
}
