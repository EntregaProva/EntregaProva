import { useRef, useState, type FormEvent } from "react";
import { sendProof } from "../api/deliveries.ts";
import { ApiError, mensagemDoErro } from "../api/client.ts";
import { formatarDataHora, novaChaveDeIdempotencia } from "../format.ts";
import { useDeliveryPages } from "../hooks/useDeliveryPages.ts";
import DeliveryPagination from "../components/DeliveryPagination.tsx";
import { infoDoStatus } from "../status.ts";
import { validarFoto } from "../validation.ts";
import StateMessage from "../components/StateMessage.tsx";
import ProofPhotoCapture from "../components/ProofPhotoCapture.tsx";
import { useAuth } from "../auth/useAuth.ts";
import type { View } from "../views.ts";

interface ProofAttempt {
  deliveryId: string;
  photo: File;
  receiverName: string;
  capturedAt: string;
  key: string;
  uncertain: boolean;
}

export default function CapturePage({ onNavigate }: { onNavigate: (view: View) => void }) {
  const [status, setStatus] = useState<"PENDENTE" | "REJEITADO">("PENDENTE");
  const { data, error, loading, reload, firstPage, pagination } = useDeliveryPages(status);
  const { role } = useAuth();
  const [entregaId, setEntregaId] = useState("");
  const [foto, setFoto] = useState<File | null>(null);
  const [capturadaEm, setCapturadaEm] = useState<string | null>(null);
  const [recebedor, setRecebedor] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [preparando, setPreparando] = useState(false);
  const [acordando, setAcordando] = useState(false);
  const upload = useRef<AbortController | null>(null);
  const tentativa = useRef<ProofAttempt | null>(null);
  const elegiveis = data ?? [];
  const selecionada = elegiveis.find((entrega) => entrega.id === entregaId);

  function trocarEntrega(proxima: string, navegar?: () => void) {
    if ((foto || recebedor.trim() || preparando) &&
        !window.confirm("Descartar o preenchimento desta entrega e continuar?")) return;
    setEntregaId(proxima);
    setFoto(null);
    setCapturadaEm(null);
    setRecebedor("");
    setErro(null);
    setFormKey((key) => key + 1);
    navegar?.();
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (upload.current || preparando) return;
    if (!selecionada) return setErro("Escolha a entrega.");
    if (!foto || !capturadaEm) return setErro("Revise o recorte e confirme a foto do comprovante.");
    if (!recebedor.trim()) return setErro("Informe o nome de quem recebeu.");
    const problema = validarFoto(foto);
    if (problema) return setErro(problema);

    const previous = tentativa.current;
    const sameOperation = Boolean(previous && previous.deliveryId === entregaId && previous.photo === foto &&
      previous.receiverName === recebedor.trim() && previous.capturedAt === capturadaEm);
    if (!sameOperation && previous?.uncertain) {
      const confirmed = window.confirm(
        "O resultado do envio anterior é incerto. Se ele foi salvo, esta será uma nova operação. Deseja continuar com os dados atuais?",
      );
      if (!confirmed) return;
    }

    const operation: ProofAttempt = sameOperation && previous ? previous : {
      deliveryId: entregaId,
      photo: foto,
      receiverName: recebedor.trim(),
      capturedAt: capturadaEm,
      key: novaChaveDeIdempotencia(),
      uncertain: false,
    };
    tentativa.current = operation;
    setErro(null);
    setEnviando(true);
    const controller = new AbortController();
    upload.current = controller;
    try {
      await sendProof({
        deliveryId: operation.deliveryId,
        photo: operation.photo,
        receiverName: operation.receiverName,
        capturedAt: operation.capturedAt,
        idempotencyKey: operation.key,
      }, { signal: controller.signal, onWaking: setAcordando });
      tentativa.current = null;
      setSucesso("Comprovante enviado com sucesso.");
      setEntregaId("");
      setFoto(null);
      setCapturadaEm(null);
      setRecebedor("");
      setFormKey((k) => k + 1);
      firstPage();
    } catch (e: unknown) {
      if (tentativa.current === operation && e instanceof ApiError) {
        operation.uncertain = e.status === 0 || e.status >= 500;
      }
      setErro(mensagemDoErro(e));
    } finally {
      upload.current = null;
      setEnviando(false);
    }
  };

  const isSameAttempt = Boolean(tentativa.current && foto && capturadaEm &&
    tentativa.current.deliveryId === entregaId && tentativa.current.photo === foto &&
    tentativa.current.receiverName === recebedor.trim() && tentativa.current.capturedAt === capturadaEm);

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
        <button type="button" className="button secondary" aria-pressed={status === "PENDENTE"} disabled={enviando}
          onClick={() => { if (status !== "PENDENTE") trocarEntrega("", () => setStatus("PENDENTE")); }}>Pendentes</button>
        <button type="button" className="button secondary" aria-pressed={status === "REJEITADO"} disabled={enviando}
          onClick={() => { if (status !== "REJEITADO") trocarEntrega("", () => setStatus("REJEITADO")); }}>Rejeitadas</button>
      </div>
      {sucesso && <div className="alert success" role="status">✓ {sucesso}</div>}
      {loading && <StateMessage kind="loading" message="Carregando entregas..." />}
      {!loading && error && <StateMessage kind="error" message={error} onRetry={reload} />}
      {!loading && !error && data && elegiveis.length === 0 && (
        <StateMessage kind="empty" message={status === "PENDENTE" ? "Não há entregas pendentes." : "Não há entregas rejeitadas."}
          actionLabel={role === "admin" ? "Importar XML" : "Ver entregas"}
          onAction={() => onNavigate(role === "admin" ? "importar" : "entregas")} />
      )}

      {!loading && !error && elegiveis.length > 0 && (
        <form key={formKey} className="panel form-panel proof-form" onSubmit={handleSubmit} noValidate>
          <label htmlFor="entrega">Entrega</label>
          <select id="entrega" value={entregaId} disabled={enviando} onChange={(e) => trocarEntrega(e.target.value)}>
            <option value="">Selecione a entrega...</option>
            {elegiveis.map((d) => (
              <option key={d.id} value={d.id}>
                NF-e {d.invoiceNumber} — {d.recipient} ({infoDoStatus(d.status).label})
              </option>
            ))}
          </select>

          {selecionada?.rejectionReason && (
            <div className="alert error"><strong>Motivo da rejeição</strong><p>{selecionada.rejectionReason}</p></div>
          )}
          <ProofPhotoCapture disabled={enviando || !selecionada} onBusyChange={setPreparando} onChange={(photo) => {
            setFoto(photo?.file ?? null);
            setCapturadaEm(photo?.capturedAt ?? null);
            setErro(null);
            setSucesso(null);
          }} />

          <label htmlFor="recebedor">Nome de quem recebeu</label>
          <input id="recebedor" type="text" autoComplete="off" value={recebedor} disabled={enviando} onChange={(e) => setRecebedor(e.target.value)} />

          {capturadaEm && <p className="hint">Data e hora da captura: {formatarDataHora(capturadaEm)}</p>}
          {tentativa.current?.uncertain && <p className="hint">A tentativa anterior pode ter sido salva. Reenvie exatamente os mesmos dados para usar a mesma chave de idempotência.</p>}

          {erro && <div className="alert error" role="alert"><span aria-hidden="true">✕</span> {erro}</div>}
          <div className="form-actions">
            <button type="submit" className="button primary" disabled={enviando || preparando || !foto || !selecionada}>
              {acordando ? "Acordando servidor..." : enviando ? "Enviando..." : isSameAttempt ? "Tentar de novo" : "Enviar comprovante"}
            </button>
            {enviando && <button type="button" className="button secondary" onClick={() => upload.current?.abort()}>Cancelar envio</button>}
          </div>
        </form>
      )}
      <DeliveryPagination
        page={pagination.page}
        disabled={loading || enviando}
        previous={pagination.previous && (() => trocarEntrega("", pagination.previous))}
        next={pagination.next && (() => trocarEntrega("", pagination.next))}
      />
    </>
  );
}
