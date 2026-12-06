import { requireOptionalNativeModule } from "expo";
import { File } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { isProofSizeAllowed } from "./delivery-contract";
import { receiptSuggestions } from "./receipt-name";

const ocr = requireOptionalNativeModule<{ recognizeText(uri: string): Promise<string> }>("ReceiptOcr");
const compression = [
  { pixels: 1280, quality: 0.82 }, { pixels: 1280, quality: 0.68 },
  { pixels: 1120, quality: 0.62 }, { pixels: 960, quality: 0.55 },
  { pixels: 800, quality: 0.46 },
];

export function discardPhoto(uri: string) {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch { /* O cache pode ter sido limpo pelo sistema. */ }
}

export async function preparePhoto(uri: string, width: number, height: number) {
  for (const { pixels, quality } of compression) {
    const context = ImageManipulator.manipulate(uri);
    try {
      if (Math.max(width, height) > pixels) {
        context.resize(width >= height ? { width: pixels } : { height: pixels });
      }
      const resized = await context.renderAsync();
      try {
        const result = await resized.saveAsync({ format: SaveFormat.JPEG, compress: quality });
        const file = new File(result.uri);
        if (isProofSizeAllowed(file.size)) return { uri: file.uri, blob: file };
        discardPhoto(result.uri);
      } finally {
        resized.release();
      }
    } finally {
      context.release();
    }
  }
  throw new Error("A foto ainda ultrapassa 300 KB. Enquadre apenas o canhoto e tire outra foto.");
}

export async function readReceipt(uri: string) {
  if (!ocr) throw new Error("A leitura está indisponível nesta versão do aplicativo.");
  return receiptSuggestions(await ocr.recognizeText(uri));
}
