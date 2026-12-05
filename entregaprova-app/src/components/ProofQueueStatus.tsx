import type { ProofQueue } from "../offline/useProofQueue.ts";

export default function ProofQueueStatus({ queue }: { queue: ProofQueue }) {
  const pending = queue.entries.filter((entry) => !entry.failure);
  const failed = queue.entries.filter((entry) => entry.failure);
  const confirmation = queue.resolution?.kind === "confirmed" ? queue.resolution : undefined;
  const canRetry = (pending.length > 0 && !queue.active) || queue.issue;
  if (queue.online && !queue.issue && !queue.entries.length && !confirmation) return null;

  return (
    <section className="panel proof-queue" aria-label="Fila de comprovantes">
      {queue.issue && <p role="alert">{queue.issue}</p>}
      {confirmation && (
        <p role="status">
          {confirmation.invoiceNumber && <><strong>NF-e {confirmation.invoiceNumber}</strong>{" · "}</>}
          {confirmation.photoAvailable ? "Envio confirmado." : "Envio confirmado, mas foto indisponível para visualização no momento."}
        </p>
      )}
      {(!queue.online || pending.length > 0 || queue.active) && (
        <p role="status">
          {!queue.online && "Você está offline. "}
          {pending.length === 1 ? "Salvo localmente (aguardando envio)." :
            pending.length > 1 ? `${pending.length} comprovantes salvos localmente (aguardando envio).` : ""}
          {!queue.online && pending.length === 0 && "Você pode registrar entregas sincronizadas neste dispositivo."}
          {queue.active && (queue.active.waking ? " Acordando servidor..." : " Enviando comprovante...")}
        </p>
      )}
      {!!pending.length && (
        <details>
          <summary>Ver envios pendentes</summary>
          <ul>
            {pending.map((entry) => (
              <li key={entry.deliveryId}>NF-e {entry.invoiceNumber} · {queue.active?.deliveryId === entry.deliveryId
                ? "Enviando" : entry.paused ? "Envio pausado" : entry.warning ?? "Aguardando envio"}</li>
            ))}
          </ul>
        </details>
      )}
      {!!failed.length && (
        <ul>
          {failed.map((entry) => (
            <li key={entry.deliveryId}>
              <strong>NF-e {entry.invoiceNumber}</strong> · {entry.failure}{" "}
              <button type="button" className="button secondary" onClick={() => {
                if (window.confirm("Remover definitivamente este comprovante da fila do dispositivo?")) queue.remove(entry.deliveryId);
              }}>Remover da fila</button>
            </li>
          ))}
        </ul>
      )}
      {(queue.active || canRetry) && (
        <div className="form-actions">
          {queue.active && <button type="button" className="button secondary" onClick={queue.cancel}>Cancelar envio</button>}
          {canRetry && <button type="button" className="button secondary" disabled={!queue.online}
            onClick={queue.retry}>Tentar enviar agora</button>}
        </div>
      )}
    </section>
  );
}
