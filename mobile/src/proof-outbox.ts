import type { QueuedCapture } from "./capture-drafts";

export function attemptKey({ id, draft }: QueuedCapture) {
  return id ? draft.linkedAttempt?.key : draft.standaloneAttempt?.key;
}

export function nextCapture(entries: QueuedCapture[], now: number, manual: boolean) {
  return entries.reduce<QueuedCapture | undefined>((oldest, entry) => {
    if (!entry.draft.pending || (!manual && (entry.draft.retryAt ?? 0) > now)) return oldest;
    return !oldest || entry.draft.shot.capturedAt < oldest.draft.shot.capturedAt ? entry : oldest;
  }, undefined);
}

export function retryDate(attempts: number, now: number) {
  return now + Math.min(60_000, 5_000 * 2 ** Math.min(Math.max(attempts - 1, 0), 4));
}
