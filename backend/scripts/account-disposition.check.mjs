import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { processAccountDeletion } from "./process-account-deletion.mjs";

const protocol = "a8020286-d445-435b-92ee-289bd41ec141";
const uid = "sintetico";
const tenant = "teste";
const id = createHash("sha256").update(uid).digest("hex");
const policy = "retencao-encomendas-v1";

function fixture(decision, replacement = { customClaims: { role: "admin", tenantId: tenant } }) {
  const events = [];
  const request = { path: `solicitacoesExclusaoConta/${id}`, id };
  const state = new Map([
    [request.path, { uid, protocolo: protocol, status: "RECEBIDA" }],
    [`aprovacoesPrivacidade/${protocol}`, decision],
    [`cadastrosPublicos/cadastro-${id}`, { uid }],
    ["tenants/teste/deliveries/legado", { comprovante: { sha256: "guardado" } }],
  ]);
  return { events, state, deps: {
    auth: {
      async getUser(identity) { return identity === uid ? { customClaims: { role: "admin", tenantId: tenant } } : replacement; },
      async updateUser() { events.push("desativar"); },
      async revokeRefreshTokens() { events.push("revogar"); },
      async deleteUser() { events.push("excluir"); },
    },
    db: {
      doc(path) { return { path, get: async () => ({ exists: state.has(path) }) }; },
      collection: () => ({ where: () => ({ limit: () => ({ get: async () => ({
        size: 1, docs: [{ ref: request, data: () => state.get(request.path) }],
      }) }) }) }),
      runTransaction: fn => fn({
        get: async ref => ({ data: () => state.get(ref.path) }),
        update: (ref, fields) => state.set(ref.path, { ...state.get(ref.path), ...fields }),
        delete: ref => state.delete(ref.path),
      }),
    },
  } };
}

const approved = {
  uid, referencia: policy, status: "APROVADA", escopo: "CONTA_E_PERFIL", provas: "PRESERVAR",
  guardaDaIdentidadeRevisada: true, responsavel: "titular-da-operacao", administradorSubstituto: "sucessor",
  validaAte: "2090-01-01T00:00:00.000Z",
};
const options = { protocol, policy, apply: true, requireApproval: true };

test("exige decisão individual, vigente e com preservação da prova antes de desativar a conta", async () => {
  for (const decision of [undefined, { ...approved, uid: "outra" }, { ...approved, provas: "APAGAR" },
    { ...approved, validaAte: "2020-01-01T00:00:00.000Z" }, { ...approved, guardaDaIdentidadeRevisada: false }]) {
    const caseData = fixture(decision);
    await assert.rejects(processAccountDeletion(caseData.deps, options), /aprovação individual/);
    assert.deepEqual(caseData.events, []);
  }
});

test("protege o acesso administrativo e mantém comprovantes no fluxo aprovado", async () => {
  const invalid = fixture(approved, { customClaims: { role: "admin", tenantId: "outra" } });
  await assert.rejects(processAccountDeletion(invalid.deps, options), /mesma empresa/);
  assert.deepEqual(invalid.events, []);

  const pending = fixture(approved);
  const replacementId = createHash("sha256").update("sucessor").digest("hex");
  pending.state.set(`solicitacoesExclusaoConta/${replacementId}`, { status: "RECEBIDA" });
  await assert.rejects(processAccountDeletion(pending.deps, options), /substituto tem uma solicitação/);
  assert.deepEqual(pending.events, []);

  const valid = fixture(approved);
  const result = await processAccountDeletion(valid.deps, options);
  assert.equal(result.status, "CONCLUIDA");
  assert.deepEqual(valid.events, ["desativar", "revogar", "excluir"]);
  assert.equal(valid.state.has(`cadastrosPublicos/cadastro-${id}`), false);
  assert.equal(valid.state.has("tenants/teste/deliveries/legado"), true);
  await processAccountDeletion(valid.deps, options);
  assert.deepEqual(valid.events, ["desativar", "revogar", "excluir"]);
});
