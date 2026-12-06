import { FieldValue } from "firebase-admin/firestore";
import { pathToFileURL } from "node:url";

export async function processAccountDeletion({ auth, db }, { protocol, apply = false, policy }) {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(protocol ?? "")) {
    throw new Error("Informe um protocolo válido");
  }
  if (apply && !/^[A-Za-z0-9_.:/-]{5,120}$/.test(policy ?? "")) {
    throw new Error("Informe a referência da aprovação de privacidade");
  }
  const requests = await db.collection("solicitacoesExclusaoConta").where("protocolo", "==", protocol).limit(2).get();
  if (requests.size !== 1) throw new Error("O protocolo deve identificar uma solicitação");
  const ref = requests.docs[0].ref;
  const record = requests.docs[0].data();
  if (!apply || record.status === "CONCLUIDA") return { protocolo: protocol, status: record.status, modo: apply ? "aplicar" : "simular" };

  const uid = await db.runTransaction(async tx => {
    const job = (await tx.get(ref)).data();
    if (job?.status === "CONCLUIDA") return null;
    if ((!job || !["RECEBIDA", "EM_ANALISE"].includes(job.status)) || typeof job.uid !== "string") {
      throw new Error("Solicitação não pode ser processada");
    }
    if (job.politica && job.politica !== policy) throw new Error("A referência de aprovação mudou");
    tx.update(ref, { status: "EM_ANALISE", politica: policy });
    return job.uid;
  });
  if (uid === null) return { protocolo: protocol, status: "CONCLUIDA", modo: "aplicar" };

  const ifExists = error => { if (error?.code !== "auth/user-not-found") throw error; };
  await auth.updateUser(uid, { disabled: true }).catch(ifExists);
  await auth.revokeRefreshTokens(uid).catch(ifExists);
  const profile = db.doc(`cadastrosPublicos/cadastro-${ref.id}`);
  await db.runTransaction(async tx => {
    const data = (await tx.get(profile)).data();
    if (data?.uid !== uid) return;
    if (typeof data.conviteId === "string" && /^[0-9a-f]{64}$/.test(data.conviteId)) {
      const invitation = db.doc(`convitesUsuarios/${data.conviteId}`);
      const invitationData = (await tx.get(invitation)).data();
      if (invitationData?.aceitoPor === uid) tx.delete(invitation);
    }
    tx.delete(profile);
  });
  await auth.deleteUser(uid).catch(ifExists);
  await db.runTransaction(async tx => {
    if ((await tx.get(ref)).data()?.status !== "CONCLUIDA") {
      tx.update(ref, { status: "CONCLUIDA", uid: FieldValue.delete(), concluidaEm: FieldValue.serverTimestamp() });
    }
  });
  return { protocolo: protocol, status: "CONCLUIDA", modo: "aplicar" };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const project = process.argv.find(arg => arg.startsWith("--projeto="))?.slice("--projeto=".length);
    const protocol = process.argv.find(arg => arg.startsWith("--protocolo="))?.slice("--protocolo=".length);
    const apply = process.argv.includes("--apply");
    const emuladorLocal = value => /^(localhost|127\.0\.0\.1):\d+$/.test(value ?? "");
    if (!project || project !== process.env.FIREBASE_PROJECT_ID) throw new Error("Indique o projeto Firebase configurado");
    if (apply && (!project.startsWith("demo-") || !emuladorLocal(process.env.FIREBASE_AUTH_EMULATOR_HOST) ||
        !emuladorLocal(process.env.FIRESTORE_EMULATOR_HOST))) {
      throw new Error("O processamento foi habilitado somente em emuladores até a homologação da política de guarda");
    }
    const firebase = await import("../dist/config/firebase.js");
    const result = await processAccountDeletion(firebase, { protocol, apply, policy: process.env.ACCOUNT_DELETION_APPROVAL_REFERENCE });
    console.log(JSON.stringify(result));
  } catch {
    console.error("Processamento interrompido. Confira projeto, protocolo e aprovação de privacidade.");
    process.exitCode = 1;
  }
}
