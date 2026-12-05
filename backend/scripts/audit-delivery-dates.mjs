import { deleteApp, initializeApp } from "firebase-admin/app";
import { FieldPath, getFirestore, Timestamp } from "firebase-admin/firestore";

const PAGE_SIZE = 250;
const ISO_WITH_ZONE = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

function normalizeDate(value) {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value !== "string") return null;
  const day = ISO_WITH_ZONE.exec(value)?.[1];
  const instant = new Date(value);
  if (!day || !Number.isFinite(instant.getTime()) ||
      new Date(day).toISOString().slice(0, 10) !== day) return null;
  const iso = instant.toISOString();
  return iso.length === 24 ? iso : null;
}

async function audit(db, apply) {
  const result = { modo: apply ? "aplicacao" : "simulacao", total: 0, ok: 0, ausentes: 0,
    normalizaveis: 0, invalidas: 0, atualizadas: 0 };
  const deliveries = db.collectionGroup("deliveries").orderBy(FieldPath.documentId()).limit(PAGE_SIZE);
  let cursor;
  for (;;) {
    const page = await (cursor ? deliveries.startAfter(cursor) : deliveries).get();
    const batch = apply ? db.batch() : null;
    let writes = 0;
    for (const doc of page.docs) {
      if (!/^tenants\/[^/]+\/deliveries\/[^/]+$/.test(doc.ref.path)) continue;
      result.total++;
      const original = doc.get("criadoEm");
      const missing = original === null || original === undefined;
      const date = missing ? doc.createTime.toDate().toISOString() : normalizeDate(original);
      if (!date || !/^\d{44}$/.test(doc.id)) {
        result.invalidas++;
        continue;
      }
      if (date === original) {
        result.ok++;
        continue;
      }
      if (missing) result.ausentes++;
      else result.normalizaveis++;
      if (batch) {
        batch.update(doc.ref, { criadoEm: date }, { lastUpdateTime: doc.updateTime });
        writes++;
      }
    }
    if (batch && writes) {
      await batch.commit();
      result.atualizadas += writes;
    }
    if (page.size < PAGE_SIZE) return result;
    cursor = page.docs.at(-1);
  }
}

const [projectId, option, ...extra] = process.argv.slice(2);
if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId ?? "") || extra.length ||
    (option !== undefined && option !== "--apply")) {
  console.error("Uso: node scripts/audit-delivery-dates.mjs ID_DO_PROJETO [--apply]");
  process.exitCode = 1;
} else {
  const app = initializeApp({ projectId });
  try {
    const result = await audit(getFirestore(app), option === "--apply");
    console.log(JSON.stringify(result));
    if (result.invalidas > 0) process.exitCode = 2;
  } catch {
    console.error("Auditoria interrompida. Verifique as credenciais, o projeto e alterações concorrentes. Execute a simulação novamente.");
    process.exitCode = 1;
  } finally {
    await deleteApp(app);
  }
}
