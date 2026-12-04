import { pathToFileURL } from "node:url";

export async function smoke(base, expectedRevision, fetcher = fetch) {
  const target = new URL(base);
  if (!["http:", "https:"].includes(target.protocol) || target.username || target.password) throw new Error("URL de smoke inválida");
  const origin = target.href.replace(/\/$/, "");
  const result = [];
  for (const [path, status] of [["/healthz", "ok"], ["/readyz", "ready"]]) {
    const started = Date.now();
    const response = await fetcher(`${origin}${path}`, { signal: AbortSignal.timeout(15_000), redirect: "error" });
    if (response.status !== 200 || !response.headers.get("content-type")?.includes("application/json")) throw new Error(`${path}: HTTP/Content-Type inesperado (${response.status})`);
    const body = await response.json();
    if (body.status !== status || (path === "/healthz" && body.service !== "entregaprova-api")) throw new Error(`${path}: corpo inesperado`);
    if (path === "/healthz" && expectedRevision && body.revision !== expectedRevision) throw new Error("Smoke atingiu outra revisão");
    result.push({ path, status: response.status, durationMs: Date.now() - started });
  }
  return result;
}

export async function verifyProofMedia(proof, fetcher = fetch) {
  if (proof?.statusArquivo !== "DISPONIVEL" || proof.arquivoDisponivel !== true ||
      typeof proof.arquivoUrl !== "string" || !(Date.parse(proof.expiraEm) > Date.now())) {
    throw new Error("O detalhe de homologação não retornou acesso válido ao comprovante");
  }
  const url = URL.parse(proof.arquivoUrl);
  if (url?.protocol !== "https:" || url.username || url.password) {
    throw new Error("O detalhe de homologação retornou URL de comprovante inválida");
  }
  let response;
  try {
    response = await fetcher(url, { headers: { Range: "bytes=0-0" }, signal: AbortSignal.timeout(15_000), redirect: "error" });
  } catch {
    throw new Error("Falha de conexão ao verificar a mídia de homologação");
  }
  const reader = response.body?.getReader();
  try {
    const mime = response.headers.get("content-type")?.split(";")[0].trim();
    if (!response.ok || !reader || !mime || !(mime.startsWith("image/") || mime === "application/pdf")) {
      throw new Error("Resposta do armazenamento inválida");
    }
    const { value } = await reader.read();
    if (!value?.length) throw new Error("Objeto vazio");
  } catch {
    throw new Error(`A mídia de homologação não pôde ser lida (HTTP ${response.status})`);
  } finally {
    await reader?.cancel().catch(() => undefined);
  }
  return { test: "leitura do comprovante pela URL assinada", status: response.status };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const base = process.argv[2] || process.env.TARGET_API_URL;
    if (!base) throw new Error("Informe URL candidata como argumento ou TARGET_API_URL");
    console.log(JSON.stringify(await smoke(base, process.argv[3] || process.env.EXPECTED_API_REVISION)));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
