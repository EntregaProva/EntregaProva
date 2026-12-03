import { useEffect, useRef, useState } from "react";
import { ApiError, isTransientProofError, mensagemDoErro } from "../api/client.ts";
import { sendProof } from "../api/deliveries.ts";
import type { RoleSession } from "../auth/roleSession.ts";
import {
  claimProof, proofScope, readQueue, removeFailedProof, resumeQueue, settleProof, type QueuedProof,
} from "./proofStore.ts";

interface QueueState {
  entries: QueuedProof[];
  online: boolean;
  active?: { deliveryId: string; waking: boolean };
  sent?: { deliveryId: string };
  issue?: string;
}

interface QueueCommands {
  scope: string;
  changed: () => void;
  retry: () => void;
  cancel: () => void;
  remove: (deliveryId: string) => void;
}

const STORAGE_ERROR = "Não foi possível acessar os comprovantes salvos neste dispositivo.";

export function useProofQueue(session: RoleSession | null) {
  const scope = session ? proofScope(session) : null;
  const [view, setView] = useState<{ session: RoleSession; state: QueueState }>();
  const commands = useRef<QueueCommands>();

  useEffect(() => {
    if (!session || !scope) return;
    const account = session;
    const owner = crypto.randomUUID();
    const channel = typeof BroadcastChannel === "function" ? new BroadcastChannel("entregaprova:proofs") : null;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let inFlight: AbortController | undefined;
    let pausing = false;
    let running = false;
    let requested = false;
    let state: QueueState = { entries: [], online: navigator.onLine };

    const show = (patch: Partial<QueueState>) => {
      state = { ...state, ...patch };
      if (!disposed) setView({ session: account, state });
    };
    const tellTabs = (sent?: string) => { if (!disposed) channel?.postMessage({ scope, sent }); };
    const signalChange = () => {
      tellTabs();
      void process();
    };

    async function process() {
      if (disposed) return;
      if (running) {
        requested = true;
        return;
      }
      clearTimeout(timer);
      running = true;
      let canSchedule = true;
      try {
        show({ entries: await readQueue(account), online: navigator.onLine, issue: undefined });
        if (!disposed && navigator.onLine) {
          const proof = await claimProof(account, owner);
          if (proof) {
            const controller = new AbortController();
            inFlight = controller;
            pausing = false;
            try {
              if (disposed) controller.abort();
              show({ active: { deliveryId: proof.deliveryId, waking: false } });
              await sendProof({
                deliveryId: proof.deliveryId,
                receiverName: proof.receiverName,
                capturedAt: proof.capturedAt,
                idempotencyKey: proof.idempotencyKey,
                photo: new File([proof.photo], proof.fileName, { type: proof.photo.type, lastModified: Date.parse(proof.capturedAt) }),
              }, {
                session: account, signal: controller.signal,
                onWaking: (waking) => show({ active: { deliveryId: proof.deliveryId, waking } }),
              });
              if (await settleProof(account, proof.deliveryId, owner, { sent: true })) {
                show({ sent: { deliveryId: proof.deliveryId } });
                tellTabs(proof.deliveryId);
              }
            } catch (error) {
              const delay = Math.min(60_000, 5000 * 2 ** Math.min(proof.attempts - 1, 4));
              const authChanged = error instanceof ApiError && (error.status === 401 || error.code === "SESSAO_ALTERADA");
              const waiting = disposed || authChanged || isTransientProofError(error);
              const message = mensagemDoErro(error);
              await settleProof(account, proof.deliveryId, owner, waiting ? {
                sent: false, warning: disposed ? undefined : message, nextAttemptAt: Date.now() + (authChanged ? 60_000 : delay),
                paused: pausing,
              } : { sent: false, failure: message, nextAttemptAt: 0 });
              tellTabs();
            } finally {
              inFlight = undefined;
              show({ active: undefined });
            }
            if (!disposed) show({ entries: await readQueue(account) });
          }
        }
      } catch {
        canSchedule = false;
        show({ issue: STORAGE_ERROR });
      } finally {
        running = false;
        if (!disposed) {
          if (requested) {
            requested = false;
            timer = setTimeout(process, 0);
          } else if (canSchedule && navigator.onLine) {
            const now = Date.now();
            const available = state.entries.filter((entry) => !entry.failure && !entry.paused);
            if (available.length) {
              const lockedUntil = Math.max(0, ...state.entries.map(({ lease }) => lease?.until ?? 0));
              const next = Math.max(lockedUntil, Math.min(...available.map(({ nextAttemptAt }) => nextAttemptAt)));
              timer = setTimeout(process, Math.max(100, next - now));
            }
          }
        }
      }
    }

    const onOnline = () => {
      show({ online: true });
      void resumeQueueAfterConnection();
    };
    async function resumeQueueAfterConnection() {
      // Preserve explicit pauses. Wake waiting entries promptly after reconnect.
      await resumeQueue(account, false).catch(() => show({ issue: STORAGE_ERROR }));
      void process();
    }
    const onOffline = () => {
      show({ online: false });
      clearTimeout(timer);
    };
    const onVisible = () => { if (document.visibilityState === "visible") void process(); };
    const onMessage = (event: MessageEvent) => {
      if (event.data?.scope !== scope) return;
      if (typeof event.data.sent === "string") show({ sent: { deliveryId: event.data.sent } });
      void process();
    };

    commands.current = {
      scope,
      changed: signalChange,
      retry: () => {
        void resumeQueue(account).then(signalChange, () => show({ issue: STORAGE_ERROR }));
      },
      cancel: () => {
        if (!inFlight) return;
        pausing = true;
        inFlight.abort();
      },
      remove: (deliveryId) => {
        void removeFailedProof(account, deliveryId).then(signalChange, () => show({ issue: STORAGE_ERROR }));
      },
    };
    show({});
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisible);
    channel?.addEventListener("message", onMessage);
    void process();
    return () => {
      disposed = true;
      inFlight?.abort();
      clearTimeout(timer);
      commands.current = undefined;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisible);
      channel?.close();
    };
  }, [session, scope]);

  const visible: QueueState = session && view?.session === session ? view.state : { entries: [], online: navigator.onLine };
  return {
    ...visible,
    changed: () => { if (commands.current?.scope === scope) commands.current.changed(); },
    retry: () => { if (commands.current?.scope === scope) commands.current.retry(); },
    cancel: () => { if (commands.current?.scope === scope) commands.current.cancel(); },
    remove: (id: string) => { if (commands.current?.scope === scope) commands.current.remove(id); },
  };
}

export type ProofQueue = ReturnType<typeof useProofQueue>;
