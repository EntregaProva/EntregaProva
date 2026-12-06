import type { StandaloneFields } from "./standalone-receipt";

export interface CaptureScope { uid: string; tenantId: string }
export interface Shot { uri: string; width: number; height: number; capturedAt: string }
export interface Draft {
  shot: Shot;
  receiver: string;
  document: string;
  recipient: string;
  date: string;
  pending: boolean;
  linkedAttempt?: { receiver: string; key: string };
  standaloneAttempt?: StandaloneFields & { key: string };
  attempts?: number;
  retryAt?: number;
  lastError?: string;
}

export interface QueuedCapture { id?: string; draft: Draft }

// A versão web do Expo não captura arquivos e utiliza o portal para a fila web.
export function readDraft(_scope: CaptureScope, _id?: string): Draft | null { return null; }
export function saveShot(_scope: CaptureScope, _id: string | undefined, shot: Shot) { return shot; }
export function saveDraft(_scope: CaptureScope, _id: string | undefined, _draft: Draft) {}
export function clearDraft(_scope: CaptureScope, _id?: string) {}
export function preparedDraft(_scope: CaptureScope, _id: string | undefined): Blob | undefined { return undefined; }
export function keepPrepared(_scope: CaptureScope, _id: string | undefined, _uri: string) {}
export function countCaptureDrafts(_scope: CaptureScope) { return 0; }
export function clearCaptureDrafts(_scope: CaptureScope) {}
export function readCaptureQueue(_scope: CaptureScope): QueuedCapture[] { return []; }
export function setCaptureExit(_scope: CaptureScope, _active: boolean) {}
export function captureExitActive(_scope: CaptureScope) { return false; }
