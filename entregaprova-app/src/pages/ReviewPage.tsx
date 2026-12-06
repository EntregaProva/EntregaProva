import { useCallback, useEffect, useState, type FormEvent } from "react";
import { getDelivery, submitReview, type ReviewDecision } from "../api/deliveries.ts";
import { mensagemDoErro } from "../api/client.ts";
import { formatarDataHora } from "../format.ts";
import { useAsyncData } from "../hooks/useAsyncData.ts";
import { useDeliveryPages } from "../hooks/useDeliveryPages.ts";
import DeliveryPagination from "../components/DeliveryPagination.tsx";
import StateMessage from "../components/StateMessage.tsx";
import { followAppLink, routePath, type Navigate } from "../routing.ts";

export default function ReviewPage({ onNavigate, deliveryId }: { onNavigate: Navigate; deliveryId?: string }) {
  const { data, error, loading, reload, firstPage, pagination } = useDeliveryPages("COMPROVADO");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const selectedId = deliveryId ?? data?.[0]?.id;
  const selectedIndex = data?.findIndex(({ id }) => id === selectedId) ?? -1;
  const nextDelivery = data?.[selectedIndex + 1];

  const selectDelivery = (id?: string) => {
    setMessage(null);
    onNavigate("conferir", id);
  };
  const changePage = (change?: () => void) => change && (() => {
    onNavigate("conferir", undefined, true);
    change();
  });

  return (
    <>
      <section className="welcome">
        <div>
          <p className="eyebrow">JORNADA 3</p>
          <h1>Conferir comprovante</h1>
          <p className="muted">Compare os dados do XML com a foto enviada e aprove ou rejeite a entrega.</p>
        </div>
      </section>

      {message && <div className="alert success" role="status">✓ {message}</div>}
      <section className="panel review-panel" aria-label="Fila de conferência">
        {loading && <StateMessage kind="loading" message="Carregando fila de conferência..." />}
        {!loading && error && <StateMessage kind="error" message={error} onRetry={reload} />}
        {!loading && !error && data?.length === 0 && (
          <StateMessage kind="empty" message="Não há comprovantes aguardando conferência nesta página."
            actionLabel="Ver entregas" onAction={() => onNavigate("entregas")} />
        )}
        {!!data?.length && (
          <>
            <label className="review-select-label" htmlFor="review-delivery">Entrega para conferir</label>
            <select id="review-delivery" value={selectedIndex < 0 ? "" : selectedId} disabled={saving || loading}
              onChange={(event) => selectDelivery(event.target.value)}>
              {selectedIndex < 0 && <option value="" disabled>Selecione uma entrega da fila</option>}
              {data.map(entry => <option key={entry.id} value={entry.id}>NF-e {entry.invoiceNumber} — {entry.recipient}</option>)}
            </select>
            {nextDelivery && <div className="form-actions">
              <button type="button" className="button secondary" disabled={saving || loading}
                onClick={() => selectDelivery(nextDelivery.id)}>Próxima entrega</button>
            </div>}
          </>
        )}
        <DeliveryPagination {...pagination} previous={changePage(pagination.previous)} next={changePage(pagination.next)}
          disabled={loading || saving} />
        {selectedId && (
          <ReviewDetails
            key={selectedId}
            id={selectedId}
            onNavigate={onNavigate}
            saving={saving}
            setSaving={setSaving}
            refreshQueue={() => { onNavigate("conferir", undefined, true); firstPage(); }}
            onReviewed={result => {
              setMessage(result);
              onNavigate("conferir", undefined, true);
              firstPage();
            }}
          />
        )}
      </section>
    </>
  );
}

function ReviewDetails({ id, onNavigate, saving, setSaving, refreshQueue, onReviewed }: {
  id: string;
  onNavigate: Navigate;
  saving: boolean;
  setSaving: (saving: boolean) => void;
  refreshQueue: () => void;
  onReviewed: (message: string) => void;
}) {
  const load = useCallback(() => getDelivery(id), [id]);
  const { data: item, error, loading, reload } = useAsyncData(load, true);
  const [reason, setReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [photoState, setPhotoState] = useState<"loading" | "loaded" | "error">("loading");
  const [expiredAt, setExpiredAt] = useState<string>();
  const [reviewedPdfUrl, setReviewedPdfUrl] = useState<string>();
  const proof = item?.proof;
  const expiresAt = proof?.expiresAt;
  const expiry = expiresAt ? Date.parse(expiresAt) : NaN;

  useEffect(() => {
    if (!expiresAt || !Number.isFinite(expiry)) return;
    const remaining = expiry - Date.now();
    if (remaining > 0) {
      const timer = window.setTimeout(() => setExpiredAt(expiresAt), remaining);
      return () => window.clearTimeout(timer);
    }
  }, [expiry, expiresAt]);

  if (!item && loading) return <StateMessage kind="loading" message="Carregando o comprovante selecionado..." />;
  if (!item && error) return <StateMessage kind="error" message={error} onRetry={reload} />;
  if (!item) return null;
  if (item.status !== "COMPROVADO") {
    return <StateMessage kind="empty" message="Esta entrega saiu da fila de conferência." actionLabel="Atualizar fila" onAction={refreshQueue} />;
  }
  const refreshPhoto = () => {
    setPhotoState("loading");
    reload();
  };
  const expired = Number.isFinite(expiry) && (expiredAt === expiresAt || expiry <= Date.now());
  const status = proof?.fileStatus ?? "SEM_ARQUIVO";
  const temporaryError = Boolean(error) || status === "STORAGE_INDISPONIVEL" ||
    (status === "DISPONIVEL" && (!proof?.photoUrl || photoState === "error"));
  const photoUrl = !loading && !expired && !temporaryError && status === "DISPONIVEL" ? proof?.photoUrl : undefined;
  const isPdf = proof?.mime === "application/pdf";
  const canApprove = Boolean(photoUrl) && (isPdf ? reviewedPdfUrl === photoUrl : photoState === "loaded");

  const decide = async (decision: ReviewDecision) => {
    if (saving || (decision === "approved" && (!canApprove || expiry <= Date.now()))) return;
    if (decision === "rejected" && !reason.trim()) {
      setActionError("Informe o motivo da rejeição.");
      return;
    }
    setSaving(true);
    setActionError(null);
    try {
      await submitReview({ deliveryId: id, decision, reason: decision === "rejected" ? reason.trim() : undefined });
      onReviewed(decision === "approved" ? "Comprovante aprovado." : "Comprovante rejeitado.");
    } catch (e: unknown) {
      setActionError(mensagemDoErro(e));
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void decide("rejected");
  };

  return (
    <>
    <div className="review-columns">
      <article className="review-side">
        <h2>Dados do XML</h2>
        <dl className="review-facts">
          <div><dt>Nota fiscal</dt><dd>{item.invoiceNumber}</dd></div>
          <div><dt>Chave de acesso</dt><dd>{item.accessKey}</dd></div>
          <div><dt>Destinatário</dt><dd>{item.recipient}</dd></div>
        </dl>
        <div className="form-actions">
          <a className="button secondary" href={routePath("entregas", id)}
            onClick={(event) => followAppLink(event, () => onNavigate("entregas", id))}>Ver detalhes da entrega</a>
        </div>
      </article>
      <article className="review-side">
        <h2>Foto do comprovante</h2>
        {photoUrl && (isPdf ? <>
          <a href={photoUrl} target="_blank" rel="noopener noreferrer" className="button secondary">Abrir comprovante em PDF</a>
          <p><label><input type="checkbox" checked={reviewedPdfUrl === photoUrl}
            onChange={event => setReviewedPdfUrl(event.target.checked ? photoUrl : undefined)} /> Conferi o comprovante em PDF</label></p>
        </> : <img className="review-photo" src={photoUrl} alt={`Comprovante da NF-e ${item.invoiceNumber}`}
          onLoad={() => setPhotoState("loaded")} onError={() => setPhotoState("error")} />)}
        {(loading || (photoUrl && !isPdf && photoState === "loading")) && <p className="hint" role="status">Carregando a foto…</p>}
        {photoUrl && expiresAt && <p className="hint">Link temporário válido até {formatarDataHora(expiresAt)}.</p>}
        {!loading && !photoUrl && (
          <div className="form-actions">
            <p className="hint" role="status">{
              error ? "Não foi possível atualizar o acesso à foto."
                : expired ? "O link da foto expirou."
                  : temporaryError ? "A foto está temporariamente indisponível."
                    : status === "ARQUIVO_AUSENTE" ? "O arquivo do comprovante não foi encontrado no armazenamento."
                      : "Esta entrega não tem arquivo de comprovante registrado."
            }</p>
            {(expired || temporaryError) && <button type="button" className="button secondary" disabled={saving}
              onClick={refreshPhoto}>{error || !expired ? "Tentar novamente" : "Atualizar link"}</button>}
          </div>
        )}
        <dl className="review-facts">
          <div><dt>Recebido por</dt><dd>{proof?.receiverName || "—"}</dd></div>
          <div><dt>Capturado em</dt><dd>{formatarDataHora(proof?.capturedAt ?? "")}</dd></div>
        </dl>
      </article>
    </div>
    {actionError && <div className="alert error" role="alert">✕ {actionError}</div>}
    <form className="review-actions" onSubmit={handleSubmit}>
      <label htmlFor="review-reason">Motivo da rejeição <span>(obrigatório para rejeitar)</span></label>
      <textarea id="review-reason" rows={3} value={reason} disabled={saving} onChange={(e) => setReason(e.target.value)} placeholder="Descreva a divergência encontrada" />
      <div className="form-actions">
        <button type="button" className="button primary" disabled={saving || !canApprove} onClick={() => void decide("approved")}>{saving ? "Salvando..." : "Aprovar comprovante"}</button>
        <button type="submit" className="button danger-button" disabled={saving}>{saving ? "Salvando..." : "Rejeitar com motivo"}</button>
      </div>
    </form>
    </>
  );
}
