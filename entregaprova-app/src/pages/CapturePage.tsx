import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { ApiError } from "../api/client.ts";
import { listDeliveries, type Delivery, type DeliveryStatus } from "../api/deliveries.ts";
import type { RoleSession } from "../auth/roleSession.ts";
import DeliveryPagination from "../components/DeliveryPagination.tsx";
import ProofPhotoCapture, { type CapturedPhoto } from "../components/ProofPhotoCapture.tsx";
import StateMessage from "../components/StateMessage.tsx";
import { formatarDataHora, novaChaveDeIdempotencia } from "../format.ts";
import { useDeliveryPages } from "../hooks/useDeliveryPages.ts";
import { enqueueProof, readDeliveryPage, readDraft, saveDeliveryPage, saveDraft, type ProofDraft } from "../offline/proofStore.ts";
import type { ProofQueue } from "../offline/useProofQueue.ts";
import { infoDoStatus } from "../status.ts";
import { validarFoto } from "../validation.ts";
import type { View } from "../views.ts";

type CaptureStatus = "PENDENTE" | "REJEITADO";

export default function CapturePage({ onNavigate, session, queue }: {
  onNavigate: (view: View) => void;
  session: RoleSession;
  queue: ProofQueue;
}) {
  const [status, setStatus] = useState<CaptureStatus>("PENDENTE");
  const [selected, setSelected] = useState<Delivery | null>(null);
  const [saved, setSaved] = useState(false);
  const [sentNotice, setSentNotice] = useState(false);
  const dirty = useRef(false);
  const saving = useRef(false);
  const online = useRef(queue.online);

  const load = useCallback(async (cursor: string | null, filter?: DeliveryStatus) => {
    if (!filter) return listDeliveries(cursor);
    try {
      const page = await listDeliveries(cursor, filter);
      await saveDeliveryPage(session, filter, cursor, page).catch(() => undefined);
      return page;
    } catch (error) {
      if (!(error instanceof ApiError && (error.status === 0 || error.status >= 500))) throw error;
      const cached = await readDeliveryPage(session, filter, cursor).catch(() => undefined);
      if (cached) return { items: cached.items, nextCursor: cached.nextCursor, cachedAt: cached.updatedAt };
      if (!navigator.onLine) {
        throw new ApiError(0, "Conecte-se para sincronizar as entregas desta lista antes de capturar offline.");
      }
      throw error;
    }
  }, [session]);

  const { data, cachedAt, error, loading, reload, pagination } = useDeliveryPages(status, load);
  const eligible = data ?? [];
  const notifyDirty = useCallback((value: boolean) => { dirty.current = value; }, []);
  const notifySaving = useCallback((value: boolean) => { saving.current = value; }, []);

  useEffect(() => {
    if (queue.online !== online.current || queue.sent) reload();
    online.current = queue.online;
  }, [queue.online, queue.sent, reload]);

  useEffect(() => { if (queue.sent) setSentNotice(true); }, [queue.sent]);

  function changeDelivery(next: Delivery | null, navigate?: () => void) {
    if (saving.current) return;
    if (dirty.current && !window.confirm("Trocar de entrega ou página? Os dados já salvos ficam no rascunho da entrega atual.")) return;
    dirty.current = false;
    setSelected(next);
    setSaved(false);
    setSentNotice(false);
    navigate?.();
  }

  const queued = queue.entries.find((entry) => entry.deliveryId === selected?.id);
  return (
    <>
      <section className="welcome">
        <div>
          <p className="eyebrow">JORNADA 2</p>
          <h1>Capturar comprovante</h1>
          <p className="muted">Tire a foto do canhoto e informe quem recebeu a mercadoria.</p>
        </div>
      </section>

      <div className="form-actions" role="group" aria-label="Status da entrega">
        <button type="button" className="button secondary" aria-pressed={status === "PENDENTE"}
          onClick={() => { if (status !== "PENDENTE") changeDelivery(null, () => setStatus("PENDENTE")); }}>Pendentes</button>
        <button type="button" className="button secondary" aria-pressed={status === "REJEITADO"}
          onClick={() => { if (status !== "REJEITADO") changeDelivery(null, () => setStatus("REJEITADO")); }}>Rejeitadas</button>
      </div>
      {sentNotice ? <div className="alert success" role="status">✓ Comprovante enviado com sucesso.</div> :
        saved && <div className="alert success" role="status">✓ Comprovante salvo na fila de envio deste dispositivo.</div>}
      {loading && <StateMessage kind="loading" message="Carregando entregas..." />}
      {!loading && error && <StateMessage kind="error" message={error} onRetry={reload} />}
      {!loading && !error && cachedAt && (
        <p className="hint">Lista salva no dispositivo em {formatarDataHora(new Date(cachedAt).toISOString())}.</p>
      )}
      {!loading && !error && data && !eligible.length && !selected && (
        <StateMessage kind="empty"
          message={pagination.previous ? "Não há entregas nesta página." :
            status === "PENDENTE" ? "Não há entregas pendentes." : "Não há entregas rejeitadas."}
          actionLabel={session.role === "admin" ? "Importar XML" : "Ver entregas"}
          onAction={() => onNavigate(session.role === "admin" ? "importar" : "entregas")} />
      )}

      {(eligible.length > 0 || selected) && (
        <section className="panel form-panel proof-form" aria-label="Registrar comprovante">
          <label htmlFor="entrega">Entrega</label>
          <select id="entrega" value={selected?.id ?? ""} disabled={loading}
            onChange={(event) => changeDelivery(eligible.find(({ id }) => id === event.currentTarget.value) ?? null)}>
            <option value="">Selecione a entrega...</option>
            {selected && !eligible.some((delivery) => delivery.id === selected.id) && (
              <option value={selected.id}>NF-e {selected.invoiceNumber} — {selected.recipient}</option>
            )}
            {eligible.map((delivery) => (
              <option key={delivery.id} value={delivery.id}>
                NF-e {delivery.invoiceNumber} — {delivery.recipient} ({infoDoStatus(delivery.status).label})
              </option>
            ))}
          </select>
          {selected?.rejectionReason && (
            <div className="alert error"><strong>Motivo da rejeição</strong><p>{selected.rejectionReason}</p></div>
          )}
          {selected && queued && (
            <p role="status" className="hint">{queued.failure ?
              "O envio desta entrega precisa de atenção. Consulte a fila de comprovantes." :
              "O comprovante desta entrega está na fila de envio."}</p>
          )}
          {selected && !queued && (
            <CaptureDraft key={selected.id} delivery={selected} session={session} online={queue.online} onDirty={notifyDirty} onSaving={notifySaving}
              onStored={() => {
                dirty.current = false;
                setSelected(null);
                setSaved(true);
                setSentNotice(false);
                queue.changed();
              }} />
          )}
        </section>
      )}
      <DeliveryPagination
        page={pagination.page}
        disabled={loading}
        previous={pagination.previous && (() => changeDelivery(null, pagination.previous))}
        next={pagination.next && (() => changeDelivery(null, pagination.next))}
      />
    </>
  );
}

function CaptureDraft({ delivery, session, online, onDirty, onSaving, onStored }: {
  delivery: Delivery;
  session: RoleSession;
  online: boolean;
  onDirty: (dirty: boolean) => void;
  onSaving: (saving: boolean) => void;
  onStored: () => void;
}) {
  const [draft, setDraft] = useState<{ photo: CapturedPhoto | null; receiverName: string }>();
  const latestDraft = useRef<typeof draft>();
  const [error, setError] = useState<string>();
  const [storageError, setStorageError] = useState<string>();
  const [preparing, setPreparing] = useState(false);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const pendingWrite = useRef(0);

  useEffect(() => {
    let active = true;
    void readDraft(session, delivery.id).then((stored) => {
      if (!active) return;
      const photo = stored?.photo && stored.capturedAt ? {
        file: new File([stored.photo], stored.fileName ?? "canhoto.jpg", { type: stored.photo.type }),
        capturedAt: stored.capturedAt,
      } : null;
      latestDraft.current = { photo, receiverName: stored?.receiverName ?? "" };
      setDraft(latestDraft.current);
    }, () => {
      if (!active) return;
      setStorageError("Não foi possível recuperar o rascunho salvo.");
      latestDraft.current = { photo: null, receiverName: "" };
      setDraft(latestDraft.current);
    });
    return () => { active = false; pendingWrite.current += 1; };
  }, [delivery.id, session]);

  useEffect(() => {
    onDirty(Boolean(draft?.photo || draft?.receiverName.trim() || preparing || saving));
    return () => onDirty(false);
  }, [draft, preparing, saving, onDirty]);

  function update(next: NonNullable<typeof draft>) {
    latestDraft.current = next;
    setDraft(next);
    setError(undefined);
    const data: ProofDraft = {
      deliveryId: delivery.id, receiverName: next.receiverName, photo: next.photo?.file ?? null,
      capturedAt: next.photo?.capturedAt ?? null, fileName: next.photo?.file.name ?? null,
    };
    const write = ++pendingWrite.current;
    void saveDraft(session, data).then(() => {
      if (pendingWrite.current === write) setStorageError(undefined);
    }, () => {
      if (pendingWrite.current === write) {
        setStorageError("O rascunho não foi salvo neste dispositivo. Mantenha esta tela aberta para tentar novamente.");
      }
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || submitting.current || preparing) return;
    if (!draft.photo) return setError("Capture a foto do comprovante.");
    const receiverName = draft.receiverName.trim();
    if (!receiverName) return setError("Informe o nome de quem recebeu.");
    const invalid = validarFoto(draft.photo.file);
    if (invalid) return setError(invalid);
    submitting.current = true;
    onSaving(true);
    setSaving(true);
    setError(undefined);
    try {
      const queued = await enqueueProof(session, {
        deliveryId: delivery.id, invoiceNumber: delivery.invoiceNumber, receiverName,
        photo: draft.photo.file, capturedAt: draft.photo.capturedAt, idempotencyKey: novaChaveDeIdempotencia(),
      });
      if (!queued) {
        setError("Esta entrega já tem um comprovante na fila.");
        return;
      }
      onStored();
    } catch {
      setError("Não foi possível salvar o comprovante na fila. Verifique o espaço do dispositivo e tente de novo.");
    } finally {
      submitting.current = false;
      onSaving(false);
      setSaving(false);
    }
  }

  if (!draft) return <StateMessage kind="loading" message="Verificando rascunho..." />;

  return (
    <form onSubmit={(event) => void submit(event)} noValidate>
      <ProofPhotoCapture disabled={saving} initialPhoto={draft.photo} onBusyChange={setPreparing}
        onChange={(photo) => { if (latestDraft.current) update({ ...latestDraft.current, photo }); }} />
      <label htmlFor="recebedor">Nome de quem recebeu</label>
      <input id="recebedor" type="text" autoComplete="off" value={draft.receiverName} maxLength={200} disabled={saving}
        onChange={(event) => update({ ...draft, receiverName: event.currentTarget.value })} />
      {draft.photo && <p className="hint">Data e hora da captura: {formatarDataHora(draft.photo.capturedAt)}</p>}
      {storageError && <div className="alert error" role="alert">{storageError}</div>}
      {error && <div className="alert error" role="alert">{error}</div>}
      <div className="form-actions">
        <button type="submit" className="button primary" disabled={saving || preparing || !draft.photo}>
          {saving ? "Salvando..." : online ? "Enviar comprovante" : "Salvar para enviar quando voltar o sinal"}
        </button>
      </div>
    </form>
  );
}
