import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const projectId = process.argv[2];
if (process.argv.length !== 3 || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId ?? "")) {
  console.error("Informe explicitamente o ID do projeto Firebase.");
  process.exitCode = 1;
} else {
  const app = initializeApp({ projectId });
  try {
    const resultado = await getFirestore(app).collection("cadastrosPublicos")
      .orderBy("documento").count().get();
    console.log(JSON.stringify({ cadastrosComCampoDocumento: resultado.data().count }));
  } catch {
    console.error("Falha ao contar os cadastros. Verifique projeto, credenciais e acesso de leitura ao Firestore.");
    process.exitCode = 1;
  } finally {
    await deleteApp(app);
  }
}
