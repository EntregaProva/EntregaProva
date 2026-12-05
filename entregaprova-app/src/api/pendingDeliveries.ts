import { apiFetch } from "./client.ts";
import type { DeliveryStatus } from "./deliveries.ts";

export const AGING_LABELS = {
  ATE_3_DIAS: "Até 3 dias",
  DE_4_A_7_DIAS: "De 4 a 7 dias",
  DE_8_A_15_DIAS: "De 8 a 15 dias",
  ACIMA_DE_15_DIAS: "Acima de 15 dias",
} as const;

type AgingBand = keyof typeof AGING_LABELS;
type PendingStatus = Exclude<DeliveryStatus, "CONFERIDO">;
type Shipper = { id: string; nome: string };

export type PendingFilters = {
  embarcadorId: string;
  status: PendingStatus | "";
  faixaAging: AgingBand | "";
};

interface PendingTotals {
  totalPendentes: number;
  valorRetido: number;
  agingMedioDias: number;
  agingMaximoDias: number;
  faixas: { faixaAging: AgingBand; quantidade: number; valorRetido: number }[];
}

export interface PendingPage {
  pagina: number;
  tamanhoPagina: number;
  total: number;
  totais: PendingTotals;
  resumoPorEmbarcador: (PendingTotals & { embarcador: Shipper })[];
  itens: {
    entregaId: string;
    chaveAcesso: string;
    embarcador: Shipper;
    status: PendingStatus;
    pendenteDesde: string;
    agingDias: number;
    faixaAging: AgingBand;
    valorRetido: number;
  }[];
}

export function listPendingDeliveries(filters: PendingFilters, page: number) {
  const params = new URLSearchParams({ pagina: String(page) });
  for (const [name, value] of Object.entries(filters)) {
    if (value) params.set(name, value);
  }
  return apiFetch<PendingPage>(`/pendencias?${params}`);
}
