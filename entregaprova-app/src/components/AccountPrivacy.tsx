import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { EmailAuthProvider, reauthenticateWithCredential, type User } from "firebase/auth";
import { apiFetch } from "../api/client.ts";
import type { components } from "../api/schema";

type Deletion = components["schemas"]["AccountDeletion"];
const endpoint = "/conta/exclusao";
const situations = { RECEBIDA: "Solicitação recebida", EM_ANALISE: "Em análise", CONCLUIDA: "Concluída" };

export default function AccountPrivacy({ user }: { user: User }) {
  const modal = useRef<HTMLDialogElement>(null);
  const running = useRef(false);
  const title = useId();
  const [password, setPassword] = useState("");
  const [deletion, setDeletion] = useState<Deletion | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const open = useCallback(() => {
    if (!modal.current || modal.current.open) return;
    modal.current.showModal();
    setDeletion(null);
    setError("");
    setLoading(true);
    void apiFetch<Deletion | null>(endpoint).then(setDeletion, () => {
      setError("Não foi possível consultar a solicitação. Confira a conexão e tente novamente.");
    }).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (new URLSearchParams(location.search).get("acao") === "excluir-conta") open();
  }, [open]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user.email || running.current) return;
    running.current = true;
    setLoading(true);
    setError("");
    try {
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
      await user.getIdToken(true);
      setDeletion(await apiFetch<Deletion>(endpoint, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmar: true }),
      }));
    } catch {
      setError("Não foi possível confirmar a solicitação. Confira sua senha e a conexão.");
    } finally {
      setPassword("");
      setLoading(false);
      running.current = false;
    }
  }

  return <>
    <button type="button" className="button secondary" onClick={open}>Conta e privacidade</button>
    <dialog ref={modal} aria-labelledby={title} className="accessibility-settings"
      onClose={() => setPassword("")} onCancel={event => { if (loading) event.preventDefault(); }}>
      <h2 id={title}>Exclusão da conta</h2>
      <p>A solicitação será analisada. Documentos sujeitos a obrigações de guarda seguem o prazo aplicável.</p>
      {deletion ? <p role="status"><strong>{situations[deletion.status]}</strong><br />Protocolo {deletion.protocolo}</p> :
        <form onSubmit={submit}>
          <label>Confirme sua senha
            <input type="password" value={password} required autoComplete="current-password"
              onChange={event => setPassword(event.target.value)} disabled={loading} />
          </label>
          <button type="submit" className="button danger-button" disabled={loading || !user.email || !password}>
            Solicitar exclusão
          </button>
        </form>}
      {loading && <p role="status">Aguarde…</p>}
      {error && <p className="alert error" role="alert">{error}</p>}
      <form method="dialog"><button type="submit" className="button secondary" disabled={loading}>Fechar</button></form>
    </dialog>
  </>;
}
