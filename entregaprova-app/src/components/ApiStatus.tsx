import { useEffect, useState } from "react";
import { apiHealthUrl } from "../api/client.ts";

type Status = "carregando" | "ok" | "erro" | "offline";

const TEXTO: Record<Status, string> = {
  carregando: "Verificando API...",
  ok: "API conectada",
  erro: "API indisponível",
  offline: "Sem conexão",
};

export default function ApiStatus() {
  const [status, setStatus] = useState<Status>("carregando");

  useEffect(() => {
    let request: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      request?.abort();
      clearTimeout(timer);
      if (!navigator.onLine) {
        setStatus("offline");
        return;
      }
      setStatus("carregando");
      const controller = new AbortController();
      request = controller;
      timer = setTimeout(() => {
        controller.abort();
        if (request === controller) setStatus("erro");
      }, 5000);
      void fetch(apiHealthUrl, { signal: controller.signal, cache: "no-store" })
        .then((res) => {
          if (!controller.signal.aborted) setStatus(res.ok ? "ok" : "erro");
        })
        .catch(() => {
          if (!controller.signal.aborted) setStatus("erro");
        })
        .finally(() => {
          if (request === controller) clearTimeout(timer);
        });
    };
    const onVisible = () => { if (document.visibilityState === "visible") check(); };
    check();
    window.addEventListener("online", check);
    window.addEventListener("offline", check);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      request?.abort();
      clearTimeout(timer);
      window.removeEventListener("online", check);
      window.removeEventListener("offline", check);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return (
    <div className="api-status" role="status" aria-live="polite" aria-label={TEXTO[status]} title={TEXTO[status]}>
      <span aria-hidden="true" className={"api-dot " + (status === "offline" ? "erro" : status === "carregando" ? "" : status)} />
      <span className="api-status-label">{TEXTO[status]}</span>
    </div>
  );
}
