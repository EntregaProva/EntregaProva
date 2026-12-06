import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { TITULO, type View } from "./views.ts";

const VIEWS = Object.keys(TITULO) as View[];
const DETAIL_VIEWS = new Set<View>(["entregas", "capturar", "conferir"]);
const DELIVERY_ID = /^(?:\d{44}|avulso_[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})$/;
const HISTORY_KEY = "entregaprovaIndex";

export interface Route {
  view: View;
  deliveryId?: string;
}

export type Navigate = (view: View, deliveryId?: string, replace?: boolean) => void;

export function parseRoute(path: string): Route | null {
  const match = /^\/([a-z]+)(?:\/([^/]+))?\/?$/.exec(path);
  if (!match) return null;
  const view = VIEWS.find((candidate) => candidate === match[1]);
  const deliveryId = match[2];
  return view && (!deliveryId || (DETAIL_VIEWS.has(view) && DELIVERY_ID.test(deliveryId)))
    ? { view, deliveryId }
    : null;
}

export function routePath(view: View, deliveryId?: string): string {
  return "/" + view + (deliveryId ? "/" + encodeURIComponent(deliveryId) : "");
}

export function followAppLink(event: MouseEvent<HTMLAnchorElement>, navigate: () => void) {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate();
}

const readPosition = () => typeof history.state?.[HISTORY_KEY] === "number" ? Number(history.state[HISTORY_KEY]) : null;

export function useAppRoute() {
  const [path, setPath] = useState(location.pathname);
  const guard = useRef<(() => boolean) | null>(null);
  const position = useRef(readPosition() ?? 0);

  const beforeLeave = useCallback((check: () => boolean) => {
    guard.current = check;
    return () => { if (guard.current === check) guard.current = null; };
  }, []);

  const confirmLeave = useCallback(() => guard.current?.() ?? true, []);

  useEffect(() => {
    if (readPosition() === null) history.replaceState({ ...history.state, [HISTORY_KEY]: position.current }, "");
    let restoring = false;
    const pop = () => {
      if (restoring) {
        restoring = false;
        return;
      }
      const next = readPosition();
      if (next !== null && next !== position.current && !confirmLeave()) {
        restoring = true;
        history.go(position.current - next);
        return;
      }
      if (next === null) history.replaceState({ ...history.state, [HISTORY_KEY]: position.current }, "");
      else position.current = next;
      setPath(location.pathname);
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, [confirmLeave]);

  const go = useCallback((view: View, deliveryId?: string, replace = false, force = false) => {
    const next = routePath(view, deliveryId);
    if (next === location.pathname || (!force && !confirmLeave())) return;
    if (replace) history.replaceState({ ...history.state, [HISTORY_KEY]: position.current }, "", next);
    else {
      position.current += 1;
      history.pushState({ [HISTORY_KEY]: position.current }, "", next);
    }
    setPath(next);
  }, [confirmLeave]);

  return { route: parseRoute(path), go, beforeLeave, confirmLeave };
}
