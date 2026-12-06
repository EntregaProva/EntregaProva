import { useEffect, useRef, useState, type FormEvent } from "react";
import { mensagemDoErro } from "../api/client.ts";
import {
  createProofPackage, getPackageDownloadUrl, getProofPackage, PACKAGE_ID, type ProofPackage, type SummaryFormat,
} from "../api/proofPackages.ts";
import StateMessage from "../components/StateMessage.tsx";
import "./FinancialPages.css";

const STATUS_LABEL = { PROCESSANDO: "Em processamento", PRONTO: "Pronto para baixar", FALHOU: "Falha na geração" };
const POLL_MS = 2_500;

function lastPackage(key: string) {
  try {
    const id = sessionStorage.getItem(key);
    return id && PACKAGE_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

function PackageProgress({ id }: { id: string }) {
  const [job, setJob] = useState<ProofPackage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [checking, setChecking] = useState(true);
  const [expiredLink, setExpiredLink] = useState<string | null>(null);
  const expiresAt = job?.expiraEm ?? null;

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function check() {
      try {
        const next = await getProofPackage(id, controller.signal);
        if (controller.signal.aborted) return;
        setJob(next);
        if (next.status === "PROCESSANDO") timer = setTimeout(() => void check(), POLL_MS);
      } catch (failure) {
        if (!controller.signal.aborted) setError(mensagemDoErro(failure));
      } finally {
        if (!controller.signal.aborted) setChecking(false);
      }
    }
    void check();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [id, attempt]);

  useEffect(() => {
    if (!expiresAt) return;
    const timer = setTimeout(() => setExpiredLink(expiresAt), Date.parse(expiresAt) - Date.now());
    return () => clearTimeout(timer);
  }, [expiresAt]);

  function retry() {
    setError(null);
    setChecking(true);
    setAttempt(n => n + 1);
  }

  const download = job && expiresAt && expiresAt !== expiredLink && Date.parse(expiresAt) > Date.now()
    ? getPackageDownloadUrl(job) : null;

  return (
    <section className="panel financial-section" aria-labelledby="proof-package-status">
      <h2 id="proof-package-status">Acompanhamento do pacote</h2>
      {job && (
        <dl className="package-details" aria-live="polite">
          <div><dt>Status</dt><dd>{STATUS_LABEL[job.status]}</dd></div>
          <div><dt>CNPJ do embarcador</dt><dd>{job.embarcadorId}</dd></div>
          {job.status === "PRONTO" && <div><dt>Entregas no ZIP</dt><dd>{job.quantidadeEntregas}</dd></div>}
        </dl>
      )}
      {error ? <StateMessage kind="error" message={error} onRetry={retry} /> : (
        <>
          {!job && <StateMessage kind="loading" message="Consultando o pacote..." />}
          {job?.status === "FALHOU" && (
            <StateMessage kind="error" message={job.erro ?? "A geração falhou. Solicite um novo pacote."} />
          )}
          {job?.status === "PRONTO" && (
            <div className="form-actions">
              {download && expiresAt ? (
                <a className="button primary" href={download} target="_blank" rel="noopener noreferrer"
                  referrerPolicy="no-referrer" onClick={(event) => {
                    if (Date.now() < Date.parse(expiresAt)) return;
                    event.preventDefault();
                    setExpiredLink(expiresAt);
                  }}>Baixar ZIP</a>
              ) : (
                <button type="button" className="button secondary" disabled={checking} onClick={retry}>
                  {checking ? "Renovando link..." : "Renovar link de download"}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

export default function ProofPackagesPage({ scope }: { scope: string }) {
  const storageKey = `entregaprova:last-package:${scope}`;
  const [jobId, setJobId] = useState(() => lastPackage(storageKey));
  const [shipper, setShipper] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [format, setFormat] = useState<SummaryFormat>("JSON");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current) return;
    const first = new Date(`${start}T00:00:00`);
    const last = new Date(`${end}T23:59:59.999`);
    if (!Number.isFinite(first.getTime()) || !Number.isFinite(last.getTime()) || first > last) {
      setError("Informe as datas em ordem cronológica.");
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setError(null);
    setCreating(true);
    try {
      const job = await createProofPackage({
        embarcadorId: shipper, inicio: first.toISOString(), fim: last.toISOString(), formatoResumo: format,
      }, controller.signal);
      if (controller.signal.aborted) return;
      setJobId(job.id);
      try {
        sessionStorage.setItem(storageKey, job.id);
      } catch {
        // O pacote ainda é acompanhado quando o navegador bloqueia a sessão local.
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(mensagemDoErro(failure));
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setCreating(false);
    }
  }

  return (
    <>
      <section className="welcome">
        <div>
          <h1>Pacotes de comprovação</h1>
          <p className="muted">Gere um ZIP com os comprovantes conferidos de um embarcador.</p>
        </div>
      </section>
      <form className="panel financial-section" onSubmit={submit} aria-label="Gerar pacote de comprovação">
        <h2>Seleção das entregas</h2>
        <div className="financial-fields">
          <label>CNPJ do embarcador
            <input type="text" inputMode="numeric" maxLength={14} pattern="[0-9]{14}" placeholder="14 dígitos"
              required disabled={creating} value={shipper} onChange={(event) => setShipper(event.target.value)} />
          </label>
          <label>Importadas a partir de
            <input type="date" required disabled={creating} value={start} onChange={(event) => setStart(event.target.value)} />
          </label>
          <label>Importadas até
            <input type="date" required disabled={creating} min={start || undefined} value={end}
              onChange={(event) => setEnd(event.target.value)} />
          </label>
          <label>Formato do resumo
            <select value={format} disabled={creating} onChange={(event) => setFormat(event.target.value as SummaryFormat)}>
              <option value="JSON">JSON</option>
              <option value="CSV">CSV</option>
              <option value="PDF">PDF</option>
            </select>
          </label>
        </div>
        <p className="hint">As datas incluem o dia inteiro no fuso horário deste dispositivo.</p>
        <div className="form-actions">
          <button type="submit" className="button primary" disabled={creating}>{creating ? "Solicitando..." : "Gerar pacote"}</button>
        </div>
        {error && <StateMessage kind="error" message={error} />}
      </form>
      {jobId && <PackageProgress key={jobId} id={jobId} />}
    </>
  );
}
