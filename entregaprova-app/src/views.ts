import type { AppRole } from "./auth/roleSession.ts";

export type View = "visao" | "entregas" | "importar" | "capturar" | "conferir" | "usuarios" | "pendencias";

export const VIEWS_BY_ROLE = {
  admin: ["visao", "entregas", "importar", "capturar", "conferir", "pendencias", "usuarios"],
  operator: ["visao", "entregas", "importar", "conferir"],
  driver: ["visao", "entregas", "capturar"],
  financeiro: ["pendencias"],
} satisfies Record<AppRole, [View, ...View[]]>;

export const TITULO: Record<View, string> = {
  visao: "Visão geral",
  entregas: "Entregas",
  importar: "Importar XML",
  capturar: "Capturar comprovante",
  conferir: "Conferir comprovante",
  pendencias: "Pendências",
  usuarios: "Cadastrar usuário",
};
