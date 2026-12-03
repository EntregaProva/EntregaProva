export type View = "visao" | "entregas" | "importar" | "capturar" | "conferir" | "usuarios";

export const VIEWS_BY_ROLE = {
  admin: ["visao", "entregas", "importar", "capturar", "conferir", "usuarios"],
  operator: ["visao", "entregas", "importar", "conferir"],
  driver: ["visao", "entregas", "capturar"],
} satisfies Record<string, View[]>;

export const TITULO: Record<View, string> = {
  visao: "Visão geral",
  entregas: "Entregas",
  importar: "Importar XML",
  capturar: "Capturar comprovante",
  conferir: "Conferir comprovante",
  usuarios: "Cadastrar usuário",
};
