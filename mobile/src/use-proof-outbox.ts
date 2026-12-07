import { useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { addNetworkStateListener, getNetworkStateAsync } from "expo-network";
import type { User } from "@firebase/auth";
import { messageFor, sendProof, sendStandaloneProof } from "./api";
import { captureExitActive, clearDraft, preparedDraft, readCaptureQueue, readDraft, saveDraft,
  type CaptureScope, type QueuedCapture } from "./capture-drafts";
import { ApiError } from "./delivery-contract";
import { attemptKey, nextCapture, retryDate } from "./proof-outbox";
import { useProofFeedback } from "./use-proof-feedback";

type View = { pending: number; blocked: number; running: boolean; confirmed: number; issue?: string };
const initial: View = { pending: 0, blocked: 0, running: false, confirmed: 0 };

export function useProofOutbox(user: User, scope: CaptureScope, paused: boolean) {
  const feedback = useProofFeedback();
  const [view, setView] = useState(initial);
  const restart = useRef<() => void>(undefined);

  useEffect(() => {
    if (paused || Platform.OS === "web") return;
    let disposed = false;
    let draining = false;
    let activeRequest: AbortController | undefined;
    const active = () => !disposed && AppState.currentState === "active" && !captureExitActive(scope);
    const display = (entries: QueuedCapture[], running: boolean, issue?: string) => {
      if (disposed) return;
      const pending = entries.filter(({ draft }) => draft.pending).length;
      setView(previous => ({ ...previous, pending, blocked: entries.length - pending, running, issue }));
    };

    function currentFor(entry: QueuedCapture, signal: AbortSignal) {
      if (signal.aborted || !active()) return null;
      const draft = readDraft(scope, entry.id);
      return draft?.pending && attemptKey({ ...entry, draft }) === attemptKey(entry) ? draft : null;
    }

    async function send(entry: QueuedCapture, signal: AbortSignal) {
      const { id, draft } = entry;
      const photo = preparedDraft(scope, id);
      try {
        if (!photo || !attemptKey(entry)) throw new ApiError("Reabra este canhoto e confirme a foto para tentar novamente.");
        const { claims } = await user.getIdTokenResult();
        if (!currentFor(entry, signal)) return;
        if (claims.role !== "driver" || claims.tenantId !== scope.tenantId) {
          throw new ApiError("Esta sessão perdeu acesso à empresa do canhoto.");
        }
        const result = id && draft.linkedAttempt
          ? await sendProof(user, { deliveryId: id, photo, capturedAt: draft.shot.capturedAt, ...draft.linkedAttempt }, signal)
          : await sendStandaloneProof(user, { ...draft.standaloneAttempt!, photo }, signal);
        if (result.status !== "COMPROVADO" || !result.id || (id && result.id !== id)) throw new Error("Envio não confirmado.");
        if (!currentFor(entry, signal)) return;
        clearDraft(scope, id);
        setView(previous => ({ ...previous, confirmed: previous.confirmed + 1 }));
        feedback("sent");
      } catch (error: unknown) {
        const current = currentFor(entry, signal);
        if (!current) return;
        const attempts = (current.attempts ?? 0) + 1;
        const retry = !(error instanceof ApiError) || error.retrySameProof;
        saveDraft(scope, id, {
          ...current, attempts, pending: retry,
          retryAt: retry ? retryDate(attempts, Date.now()) : undefined,
          lastError: retry ? undefined : messageFor(error),
        });
        if (!retry) feedback("error");
      }
    }

    async function drain(manual = false) {
      if (draining || !active()) return;
      draining = true;
      try {
        let entries = readCaptureQueue(scope);
        display(entries, false);
        const first = nextCapture(entries, Date.now(), manual);
        if (!first || (await getNetworkStateAsync()).isConnected === false || !active()) return;
        const controller = new AbortController();
        activeRequest = controller;
        display(entries, true);
        let current: QueuedCapture | undefined = first;
        while (current && active() && !controller.signal.aborted) {
          await send(current, controller.signal);
          entries = entries.filter(entry => entry.id !== current?.id);
          current = nextCapture(entries, Date.now(), manual);
        }
        display(readCaptureQueue(scope), false);
      } catch {
        display([], false, "Não foi possível acessar os canhotos guardados. Tente novamente.");
      } finally {
        activeRequest = undefined;
        draining = false;
      }
    }

    restart.current = () => { void drain(true); };
    const network = addNetworkStateListener(state => {
      if (state.isConnected) void drain();
    });
    const foreground = AppState.addEventListener("change", state => {
      if (state === "active") void drain();
      else activeRequest?.abort();
    });
    const timer = setInterval(() => void drain(), 10_000);
    void Promise.resolve().then(() => drain());
    return () => {
      disposed = true;
      restart.current = undefined;
      activeRequest?.abort();
      network.remove();
      foreground.remove();
      clearInterval(timer);
    };
  }, [feedback, paused, scope, user]);

  return { ...view, retry: () => restart.current?.() };
}
