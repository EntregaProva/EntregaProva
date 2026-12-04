import { Timestamp } from "firebase-admin/firestore";
import type { AppDependencies } from "../dependencies.js";
import { HttpError } from "../utils/httpError.js";

const DIA_MS = 86_400_000;
const STATUS_PENDENTES = ["PENDENTE", "COMPROVADO", "REJEITADO"];
const FAIXAS = [
  { faixaAging: "ATE_3_DIAS", maximo: 3 },
  { faixaAging: "DE_4_A_7_DIAS", maximo: 7 },
  { faixaAging: "DE_8_A_15_DIAS", maximo: 15 },
  { faixaAging: "ACIMA_DE_15_DIAS", maximo: Infinity },
];

function lerInteiro(valor: unknown, campo: string, padrao: number, maximo = Number.MAX_SAFE_INTEGER) {
  if (valor === undefined) return padrao;
  if (typeof valor !== "string" || !/^\d+$/.test(valor) || Number(valor) < 1 || Number(valor) > maximo) {
    throw new HttpError(400, `${campo} inválido`);
  }
  return Number(valor);
}

function emMillis(valor: unknown) {
  if (valor instanceof Timestamp) return valor.toMillis();
  return typeof valor === "string" ? Date.parse(valor) : NaN;
}

function resumoVazio() {
  return {
    totalPendentes: 0,
    valorRetidoCentavos: 0,
    somaDias: 0,
    agingMaximoDias: 0,
    faixas: FAIXAS.map(({ faixaAging }) => ({ faixaAging, quantidade: 0, valorRetidoCentavos: 0 })),
  };
}

function acumular(resumo: ReturnType<typeof resumoVazio>, faixa: number, dias: number, centavos: number) {
  resumo.totalPendentes++;
  resumo.valorRetidoCentavos += centavos;
  resumo.somaDias += dias;
  resumo.agingMaximoDias = Math.max(resumo.agingMaximoDias, dias);
  resumo.faixas[faixa].quantidade++;
  resumo.faixas[faixa].valorRetidoCentavos += centavos;
}

function apresentar({ totalPendentes, valorRetidoCentavos, somaDias, agingMaximoDias, faixas }: ReturnType<typeof resumoVazio>) {
  return {
    totalPendentes,
    valorRetido: valorRetidoCentavos / 100,
    agingMedioDias: totalPendentes ? somaDias / totalPendentes : 0,
    agingMaximoDias,
    faixas: faixas.map(faixa => ({
      faixaAging: faixa.faixaAging,
      quantidade: faixa.quantidade,
      valorRetido: faixa.valorRetidoCentavos / 100,
    })),
  };
}

export async function listTenantPendingDeliveries(
  db: AppDependencies["db"], tenantId: string, filtros: Record<string, unknown>,
) {
  const { embarcadorId, status, faixaAging } = filtros;
  const pagina = lerInteiro(filtros.pagina, "pagina", 1);
  const tamanhoPagina = lerInteiro(filtros.tamanhoPagina, "tamanhoPagina", 20, 100);
  if (filtros.tenantId !== undefined) throw new HttpError(400, "A empresa é definida pela autenticação");
  if (embarcadorId !== undefined && (typeof embarcadorId !== "string" || !/^\d{14}$/.test(embarcadorId))) {
    throw new HttpError(400, "embarcadorId inválido");
  }
  if (status !== undefined && (typeof status !== "string" || !STATUS_PENDENTES.includes(status))) {
    throw new HttpError(400, "status inválido");
  }
  if (faixaAging !== undefined && !FAIXAS.some(faixa => faixa.faixaAging === faixaAging)) {
    throw new HttpError(400, "faixaAging inválida");
  }

  const agora = Date.now();
  const inicioPagina = (pagina - 1) * tamanhoPagina;
  const snapshot = await db.collection(`tenants/${tenantId}/deliveries`)
    .where("status", "in", status === undefined ? STATUS_PENDENTES : [status])
    .select("status", "emitente", "valorTotal", "pendenteDesde", "criadoEm").get();

  const totais = resumoVazio();
  const porEmbarcador = new Map<string, { nome: string; resumo: ReturnType<typeof resumoVazio> }>();
  const itens = [];
  for (const doc of snapshot.docs) {
    if (!/^\d{44}$/.test(doc.id)) continue;
    const id = doc.id.slice(6, 20);
    if (embarcadorId !== undefined && id !== embarcadorId) continue;

    const entrega = doc.data();
    const pendenteDesde = emMillis(entrega.pendenteDesde);
    const inicio = Number.isFinite(pendenteDesde) ? pendenteDesde : emMillis(entrega.criadoEm);
    if (!Number.isFinite(inicio)) continue;
    const agingDias = Math.max(0, Math.floor((agora - inicio) / DIA_MS));
    const indice = FAIXAS.findIndex(faixa => agingDias <= faixa.maximo);
    const faixa = FAIXAS[indice].faixaAging;
    if (faixaAging !== undefined && faixa !== faixaAging) continue;

    const nome = typeof entrega.emitente === "string" && entrega.emitente.trim() ? entrega.emitente : id;
    const valor = Number.isFinite(entrega.valorTotal) ? Math.round(entrega.valorTotal * 100) : 0;
    let grupo = porEmbarcador.get(id);
    if (!grupo) {
      grupo = { nome, resumo: resumoVazio() };
      porEmbarcador.set(id, grupo);
    }
    if (totais.totalPendentes >= inicioPagina && itens.length < tamanhoPagina) {
      itens.push({
        entregaId: doc.id, chaveAcesso: doc.id, embarcador: { id, nome }, status: entrega.status,
        pendenteDesde: new Date(inicio).toISOString(), agingDias, faixaAging: faixa, valorRetido: valor / 100,
      });
    }
    acumular(totais, indice, agingDias, valor);
    acumular(grupo.resumo, indice, agingDias, valor);
  }

  return {
    itens, pagina, tamanhoPagina, total: totais.totalPendentes, totais: apresentar(totais),
    resumoPorEmbarcador: [...porEmbarcador].map(([id, { nome, resumo }]) => ({
      embarcador: { id, nome }, ...apresentar(resumo),
    })),
  };
}
