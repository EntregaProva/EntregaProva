import { MAX_ORIGINAL_PHOTO_MIB, MAX_PROOF_BYTES, MAX_XML_MB, PHOTO_TYPES } from "./config.ts";

const MB = 1024 * 1024;

// Devolve a mensagem de erro, ou null se o arquivo está ok.
export function validarXml(file: File): string | null {
  if (!file.name.toLowerCase().endsWith(".xml")) {
    return "Poxa! Seu arquivo não foi aceito :( Envie um arquivo .xml de NF-e 4.00.";
  }
  if (file.size === 0) return "O arquivo está vazio.";
  if (file.size > MAX_XML_MB * MB) {
    return `Arquivo grande demais: o limite é ${MAX_XML_MB} MB.`;
  }
  return null;
}

export function validarFotoOriginal(file: File): string | null {
  if (!file.size) return "A foto está vazia.";
  if (file.type && !file.type.startsWith("image/")) return "Escolha um arquivo de imagem.";
  if (file.size > MAX_ORIGINAL_PHOTO_MIB * MB) return "Escolha uma imagem de até 25 MiB.";
  return null;
}

export function validarFoto(file: File): string | null {
  if (!PHOTO_TYPES.includes(file.type)) {
    return "Poxa! Sua foto não foi aceita :( Use uma imagem JPG ou PNG.";
  }
  if (file.size === 0) return "A foto está vazia.";
  if (file.size > MAX_PROOF_BYTES) return "O comprovante deve ter até 300.000 bytes.";
  return null;
}
