import { Directory, File, Paths } from "expo-file-system";
import type { CaptureScope, Draft, QueuedCapture, Shot } from "./capture-drafts";

const sessionDirectory = (scope: CaptureScope) => new Directory(Paths.document, "canhotos",
  `conta-${encodeURIComponent(scope.uid)}`, `empresa-${encodeURIComponent(scope.tenantId)}`);
const slot = (scope: CaptureScope, id?: string) => new Directory(sessionDirectory(scope),
  id ? `entrega-${encodeURIComponent(id)}` : "avulso");
const exiting = new Set<string>();

export function setCaptureExit(scope: CaptureScope, active: boolean) {
  const key = sessionDirectory(scope).uri;
  if (active) exiting.add(key);
  else exiting.delete(key);
}

export function captureExitActive(scope: CaptureScope) {
  return exiting.has(sessionDirectory(scope).uri);
}

export function readDraft(scope: CaptureScope, id?: string): Draft | null {
  const folder = slot(scope, id);
  const metadata = new File(folder, "rascunho.json");
  if (!metadata.exists) return null;
  const draft = JSON.parse(metadata.textSync()) as Draft;
  const photo = new File(folder, "foto");
  return photo.exists ? { ...draft, shot: { ...draft.shot, uri: photo.uri } } : null;
}

export function saveShot(scope: CaptureScope, id: string | undefined, shot: Shot): Shot {
  const source = new File(shot.uri);
  if (source.size < 1 || source.size > 25 * 1024 * 1024) throw new Error("A foto deve ter até 25 MB.");
  const folder = slot(scope, id);
  folder.create({ idempotent: true, intermediates: true });
  const saved = new File(folder, "foto");
  source.copySync(saved, { overwrite: true });
  return { ...shot, uri: saved.uri };
}

export function saveDraft(scope: CaptureScope, id: string | undefined, draft: Draft) {
  if (captureExitActive(scope)) throw new Error("A sessão está sendo encerrada.");
  const folder = slot(scope, id);
  folder.create({ idempotent: true, intermediates: true });
  const pending = new File(folder, "rascunho.tmp");
  pending.writeSync(JSON.stringify(draft));
  pending.moveSync(new File(folder, "rascunho.json"), { overwrite: true });
}

export function clearDraft(scope: CaptureScope, id?: string) {
  const folder = slot(scope, id);
  if (folder.exists) folder.delete();
}

export function preparedDraft(scope: CaptureScope, id?: string): Blob | undefined {
  const file = new File(slot(scope, id), "envio.jpg");
  return file.exists ? file : undefined;
}

export function keepPrepared(scope: CaptureScope, id: string | undefined, uri: string) {
  new File(uri).copySync(new File(slot(scope, id), "envio.jpg"), { overwrite: true });
}

export function countCaptureDrafts(scope: CaptureScope) {
  const folder = sessionDirectory(scope);
  return folder.exists ? folder.list().filter(entry =>
    entry instanceof Directory && new File(entry, "foto").exists).length : 0;
}

export function clearCaptureDrafts(scope: CaptureScope) {
  const folder = sessionDirectory(scope);
  if (folder.exists) folder.delete();
}

export function readCaptureQueue(scope: CaptureScope): QueuedCapture[] {
  const dir = sessionDirectory(scope);
  if (captureExitActive(scope) || !dir.exists) return [];
  const queue: QueuedCapture[] = [];
  for (const item of dir.list()) {
    if (!(item instanceof Directory) || (item.name !== "avulso" && !item.name.startsWith("entrega-"))) continue;
    const id = item.name === "avulso" ? undefined : decodeURIComponent(item.name.slice("entrega-".length));
    const draft = readDraft(scope, id);
    if (draft && (draft.pending || draft.lastError)) queue.push({ id, draft });
  }
  return queue;
}
