const deviceOnly = "Abra o app Android para capturar e processar comprovantes.";

export function discardPhoto(_uri: string) {
  // A prévia web não cria arquivos no cache nativo.
}

export async function preparePhoto(_uri: string, _width: number, _height: number): Promise<{ uri: string; blob: Blob }> {
  throw new Error(deviceOnly);
}

export async function readReceipt(_uri: string): Promise<{ receiver: string | null; document: string | null }> {
  throw new Error(deviceOnly);
}
