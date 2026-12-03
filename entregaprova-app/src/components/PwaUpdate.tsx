import { useEffect, useState } from "react";

export default function PwaUpdate({ confirmLeave }: { confirmLeave: () => boolean }) {
  const [action, setAction] = useState<(() => void) | null>(null);

  useEffect(() => {
    if (!import.meta.env.PROD || !window.isSecureContext || !("serviceWorker" in navigator)) return;
    const workers = navigator.serviceWorker;
    let registration: ServiceWorkerRegistration | undefined;
    let installing: ServiceWorker | null = null;
    let disposed = false;
    let requested = false;
    let controlled = Boolean(workers.controller);

    const reload = () => location.reload();
    const offer = () => {
      const waiting = registration?.waiting;
      if (!disposed && waiting && controlled) {
        setAction(() => () => {
          requested = true;
          waiting.postMessage({ type: "SKIP_WAITING" });
        });
      }
    };
    const watchInstall = () => {
      installing?.removeEventListener("statechange", offer);
      installing = registration?.installing ?? null;
      installing?.addEventListener("statechange", offer);
    };
    const controllerChanged = () => {
      if (!controlled) {
        controlled = true;
        return;
      }
      if (requested) reload();
      else setAction(() => reload);
    };
    const checkOnVisible = () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        void registration?.update().catch(() => undefined);
      }
    };

    workers.addEventListener("controllerchange", controllerChanged);
    document.addEventListener("visibilitychange", checkOnVisible);
    void workers.register("/service-worker.js", { updateViaCache: "none" }).then((registered) => {
      if (disposed) return;
      registration = registered;
      registration.addEventListener("updatefound", watchInstall);
      watchInstall();
      offer();
    }).catch(() => undefined);

    return () => {
      disposed = true;
      installing?.removeEventListener("statechange", offer);
      registration?.removeEventListener("updatefound", watchInstall);
      workers.removeEventListener("controllerchange", controllerChanged);
      document.removeEventListener("visibilitychange", checkOnVisible);
    };
  }, []);

  if (!action) return null;
  return (
    <div className="pwa-update panel" role="status">
      <span>Nova versão disponível</span>
      <button type="button" className="button secondary" onClick={() => { if (confirmLeave()) action(); }}>Atualizar</button>
    </div>
  );
}
