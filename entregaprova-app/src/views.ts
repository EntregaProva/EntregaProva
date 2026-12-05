import type { AppRole } from "./auth/roleSession.ts";

export type View = "visao" | "entregas" | "importar" | "capturar" | "conferir" | "usuarios" | "pendencias" | "pacotes";

export const VIEWS_BY_ROLE = {
  admin: ["visao", "entregas", "importar", "capturar", "conferir", "pendencias", "pacotes", "usuarios"],
  operator: ["visao", "entregas", "importar", "conferir", "pacotes"],
  driver: ["visao", "entregas", "capturar"],
  financeiro: ["pendencias", "pacotes"],
} satisfies Record<AppRole, [View, ...View[]]>;

export const TITULO: Record<View, string> = {
  visao: "Visão geral",
  entregas: "Entregas",
  importar: "Importar XML",
  capturar: "Capturar comprovante",
  conferir: "Conferir comprovante",
  pendencias: "Pendências",
  pacotes: "Pacotes de comprovação",
  usuarios: "Cadastrar usuário",
};
