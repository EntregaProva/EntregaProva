import { expect, it, vi } from "vitest";
import { getPackageDownloadUrl, type ProofPackage } from "./proofPackages.ts";

vi.mock("./client.ts", () => ({ apiUrl: (path: string) => `https://api.example.test/api/v1${path}` }));

const job: ProofPackage = {
  id: "deadbeef-abcd-abcd-abcd-deadbeefabcd",
  embarcadorId: "12345678000195",
  status: "PRONTO",
  criadoEm: "2026-12-05T00:00:00.000Z",
  expiraEm: "2026-12-05T00:15:00.000Z",
  quantidadeEntregas: 1,
  erro: null,
  urlDownload: "/api/v1/pacotes-comprovacao/deadbeef-abcd-abcd-abcd-deadbeefabcd/arquivo?signature=synthetic",
};

it("endereça o link assinado na API configurada", () => {
  expect(getPackageDownloadUrl(job)).toBe(`https://api.example.test${job.urlDownload}`);
  expect(getPackageDownloadUrl({ ...job, status: "PROCESSANDO" })).toBeNull();
});

it("recusa origem, pacote ou destino distintos do contrato", () => {
  for (const urlDownload of [
    `https://outro.example.test${job.urlDownload}`,
    `//outro.example.test${job.urlDownload}`,
    job.urlDownload!.replace("deadbeef", "ffffffff"),
    job.urlDownload!.replace("/arquivo", "/outra-rota"),
    job.urlDownload! + "#fragmento",
  ]) {
    expect(getPackageDownloadUrl({ ...job, urlDownload })).toBeNull();
  }
});
