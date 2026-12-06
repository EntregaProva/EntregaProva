import { useCallback, useState } from "react";
import { getDelivery } from "../api/deliveries.ts";
import { useAuth } from "../auth/useAuth.ts";
import StateMessage from "../components/StateMessage.tsx";
import { formatarDataHora } from "../format.ts";
import { useAsyncData } from "../hooks/useAsyncData.ts";
import { followAppLink, routePath, type Navigate } from "../routing.ts";
import { infoDoStatus } from "../status.ts";

export default function DeliveryDetailsPage({ id, onNavigate, refreshSignal }: {
  id: string;
  onNavigate: Navigate;
  refreshSignal?: object;
}) {
  const load = useCallback(() => getDelivery(id), [id]);
  const { data: item, error, loading, reload } = useAsyncData(load, false, refreshSignal);
  const { role } = useAuth();
  const [photoFailed, setPhotoFailed] = useState(false);
  const canCapture = (role === "driver" || role === "admin") && (item?.status === "PENDENTE" || item?.status === "REJEITADO");
  const canReview = (role === "operator" || role === "admin") && item?.status === "COMPROVADO";

  return (
    <>
      <section className="welcome">
        <div>
          <h1>{item ? "NF-e " + item.invoiceNumber : "Detalhes da entrega"}</h1>
          {item && <p className="muted">{infoDoStatus(item.status).label}</p>}
        </div>
        <a className="button secondary" href={routePath("entregas")}
          onClick={(event) => followAppLink(event, () => onNavigate("entregas"))}>Voltar às entregas</a>
      </section>
      {loading && <StateMessage kind="loading" message="Carregando a entrega..." />}
      {error && <StateMessage kind="error" message={error} onRetry={reload} />}
      {!loading && !error && item && (
        <section className="panel review-panel" aria-label="Dados da entrega">
          <dl className="review-facts">
            <div><dt>Destinatário</dt><dd>{item.recipient}</dd></div>
            <div><dt>Chave de acesso</dt><dd>{item.accessKey}</dd></div>
            <div><dt>Importada em</dt><dd>{formatarDataHora(item.createdAt)}</dd></div>
            {item.proof?.sha256 && <div><dt>SHA-256 do comprovante</dt><dd><code>{item.proof.sha256}</code></dd></div>}
          </dl>
          {item.rejectionReason && <div className="alert error"><strong>Motivo da rejeição</strong><p>{item.rejectionReason}</p></div>}
          {item.proof?.photoUrl && (item.proof.mime === "application/pdf" ? (
            <a className="button secondary" href={item.proof.photoUrl} target="_blank" rel="noopener noreferrer">
              Abrir comprovante em PDF
            </a>
          ) : photoFailed ? (
            <StateMessage kind="error" message="Não foi possível abrir a foto do comprovante." onRetry={() => {
              setPhotoFailed(false);
              reload();
            }} />
          ) : <img className="proof-preview" src={item.proof.photoUrl} alt={"Comprovante da NF-e " + item.invoiceNumber}
            onError={() => setPhotoFailed(true)} />)}
          <div className="form-actions">
            {canCapture && <a className="button primary" href={routePath("capturar", item.id)}
              onClick={(event) => followAppLink(event, () => onNavigate("capturar", item.id))}>Capturar foto</a>}
            {canReview && <a className="button primary" href={routePath("conferir", item.id)}
              onClick={(event) => followAppLink(event, () => onNavigate("conferir", item.id))}>Conferir</a>}
          </div>
        </section>
      )}
    </>
  );
}
