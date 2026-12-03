import { afterEach, describe, expect, it, vi } from "vitest";
import { compressProofCrop, decodeProofImage } from "./imageCompression.ts";

afterEach(() => vi.unstubAllGlobals());

describe("compressProofCrop", () => {
  it("desenha apenas a área selecionada e respeita os limites de tamanho", async () => {
    const renderedSizes: Array<[number, number]> = [];
    const qualities: number[] = [];
    const context = { fillRect: vi.fn(), drawImage: vi.fn(), fillStyle: "" };
    const compressedSizes = [300_001, 300_050, 300_000];
    const canvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => context),
      toBlob: vi.fn((callback: BlobCallback, _type?: string, quality?: number) => {
        renderedSizes.push([canvas.width, canvas.height]);
        qualities.push(quality ?? 0);
        const size = compressedSizes[qualities.length - 1] ?? 300_000;
        callback(new Blob([new Uint8Array(size)], { type: "image/jpeg" }));
      }),
    };

    vi.stubGlobal("document", { createElement: vi.fn(() => canvas) });
    const original = new File(["foto"], "entrega.png", { type: "image/png", lastModified: 123 });
    const source = canvas as unknown as HTMLCanvasElement;

    const compressed = await compressProofCrop(source, { x: 100, y: 250, width: 2000, height: 750 }, original);

    expect(Math.max(...renderedSizes[0])).toBe(1280);
    expect(context.drawImage).toHaveBeenCalledWith(source, 100, 250, 2000, 750, 0, 0, 1280, 480);
    expect(qualities).toEqual([0.84, 0.74, 0.64]);
    expect(compressed.size).toBe(300_000);
    expect(compressed.name).toBe("entrega.jpg");
    expect(compressed.type).toBe("image/jpeg");
    expect(canvas).toMatchObject({ width: 0, height: 0 });
  });
});


it("orienta a imagem na decodificação e fecha o bitmap depois de reduzir a área de trabalho", async () => {
  const bitmap = { width: 4000, height: 3000, close: vi.fn() };
  const decode = vi.fn().mockResolvedValue(bitmap);
  const drawImage = vi.fn();
  vi.stubGlobal("createImageBitmap", decode);
  vi.stubGlobal("document", { createElement: () => ({ getContext: () => ({ drawImage }) }) });
  const photo = new Blob(["jpeg"]);
  const canvas = await decodeProofImage(photo);
  expect(decode).toHaveBeenCalledWith(photo, { imageOrientation: "from-image" });
  expect(canvas).toMatchObject({ width: 2560, height: 1920 });
  expect(drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 2560, 1920);
  expect(bitmap.close).toHaveBeenCalledOnce();
});
