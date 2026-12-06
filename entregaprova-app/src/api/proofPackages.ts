import { apiFetch, apiUrl } from "./client.ts";

export type SummaryFormat = "JSON" | "CSV" | "PDF";
const PATH = "/pacotes-comprovacao";
export const PACKAGE_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

type PackageStatus = "PROCESSANDO" | "PRONTO" | "FALHOU";
type PackageCreated = { id: string; embarcadorId: string; status: PackageStatus; criadoEm: string };

export interface ProofPackage extends PackageCreated {
  quantidadeEntregas: number;
  erro: string | null;
  urlDownload: string | null;
  expiraEm: string | null;
}

export function createProofPackage(input: {
  embarcadorId: string;
  inicio: string;
  fim: string;
  formatoResumo: SummaryFormat;
}, signal: AbortSignal) {
  return apiFetch<PackageCreated>(PATH, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
    signal,
  });
}

export function getProofPackage(id: string, signal: AbortSignal) {
  return apiFetch<ProofPackage>(`${PATH}/${encodeURIComponent(id)}`, { signal });
}

export function getPackageDownloadUrl(job: ProofPackage) {
  if (job.status !== "PRONTO" || !job.urlDownload || !PACKAGE_ID.test(job.id)) return null;
  const path = `${PATH}/${job.id}/arquivo`;
  const prefix = `/api/v1${path}?`;
  if (!job.urlDownload.startsWith(prefix)) return null;
  const signature = job.urlDownload.slice(prefix.length);
  if (!signature || signature.includes("#")) return null;
  return apiUrl(`${path}?${signature}`);
}
