import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getIdTokenResult, onAuthStateChanged, signInWithEmailAndPassword, signOut as fbSignOut, type User } from "firebase/auth";
import { auth, firebaseConfigError } from "../firebase.ts";
import { AuthContext, type AuthContextValue } from "./useAuth.ts";
import { readSessionSnapshot, sessionFromClaims, writeSessionSnapshot, type RoleSession } from "./roleSession.ts";
import { clearOfflineSession, countOfflineProofs, proofScope, setOfflineExit } from "../offline/proofStore.ts";

const project = auth.app.options.projectId ?? auth.app.name;

type RoleCheck = { session: RoleSession | null; issue: string | null };

function signOutMessage(count: number) {
  return count === 1
    ? "Há 1 comprovante pendente neste aparelho. Se sair, ele será apagado. Sair agora?"
    : `Há ${count} comprovantes pendentes neste aparelho. Se sair, eles serão apagados. Sair agora?`;
}

async function checkRole(user: User, refresh: boolean): Promise<RoleCheck> {
  const { claims } = await getIdTokenResult(user, refresh);
  const session = sessionFromClaims(user.uid, claims);
  return {
    session,
    issue: !session && claims.role != null ? "Sua conta está sem as permissões necessárias. Fale com o responsável pela empresa." : null,
  };
}

function isNetworkFailure(error: unknown) {
  return !navigator.onLine || (error && typeof error === "object" && "code" in error && error.code === "auth/network-request-failed");
}

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<RoleSession | null>(null);
  const [authIssue, setAuthIssue] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [leaving, setLeaving] = useState(false);
  const [logoutIssue, setLogoutIssue] = useState<string>();
  const exitInProgress = useRef(false);

  useEffect(() => {
    if (!session || typeof BroadcastChannel !== "function") return;
    const tab = new BroadcastChannel("entregaprova:session-exit");
    const receive = ({ data }: MessageEvent) => {
      if (data?.scope !== proofScope(session)) return;
      setLeaving(data.active === true);
    };
    tab.addEventListener("message", receive);
    return () => tab.close();
  }, [session]);

  const leave = useCallback(async () => {
    if (exitInProgress.current || !auth.currentUser) return;
    exitInProgress.current = true;
    const active = auth.currentUser;
    const account = session ?? readSessionSnapshot(project, active.uid);
    const tab = typeof BroadcastChannel === "function" ? new BroadcastChannel("entregaprova:session-exit") : null;
    setLogoutIssue(undefined);
    try {
      // Antes de apagar, avisar sobre trabalho que ainda não chegou ao servidor.
      const count = account && typeof indexedDB !== "undefined" ? await countOfflineProofs(account) : 0;
      if (count && !window.confirm(signOutMessage(count))) return;
      if (auth.currentUser !== active) return;
      setLeaving(true);
      if (account) {
        setOfflineExit(account, true);
        tab?.postMessage({ scope: proofScope(account), active: true });
        if (typeof indexedDB !== "undefined") await clearOfflineSession(account);
      }
      writeSessionSnapshot(project, active.uid, null);
      await fbSignOut(auth);
      if (/^\/(entregas|capturar|conferir)\/[^/]+\/?$/.test(location.pathname)) {
        history.replaceState(history.state, "", "/");
        window.dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
      }
    } catch {
      setLogoutIssue("Não foi possível concluir a saída e limpar os dados deste aparelho. Tente novamente.");
    } finally {
      if (account) {
        setOfflineExit(account, false);
        tab?.postMessage({ scope: proofScope(account), active: false });
      }
      tab?.close();
      setLeaving(false);
      exitInProgress.current = false;
    }
  }, [session]);

  const accept = useCallback((active: User, result: RoleCheck) => {
    writeSessionSnapshot(project, active.uid, result.session);
    setSession((current) => {
      const next = result.session;
      return next && current?.uid === next.uid && current.tenantId === next.tenantId && current.role === next.role ? current : next;
    });
    setAuthIssue(result.issue);
  }, []);

  useEffect(() => {
    let requestId = 0;
    const load = async (active: User, useSnapshot: boolean) => {
      const request = ++requestId;
      const current = () => request === requestId && auth.currentUser === active;
      let confirmed = false;
      const snapshot = readSessionSnapshot(project, active.uid);
      if (useSnapshot && !navigator.onLine && snapshot) {
        setSession(snapshot);
        setLoading(false);
      }
      try {
        const result = await checkRole(active, false);
        if (!current()) return;
        accept(active, result);
        confirmed = !!result.session;
        if (confirmed || !navigator.onLine || result.issue) setLoading(false);
      } catch (error) {
        if (!current()) return;
        if (isNetworkFailure(error) && snapshot) {
          setSession(snapshot);
          setAuthIssue(null);
          confirmed = true;
          setLoading(false);
        } else if (!isNetworkFailure(error)) {
          accept(active, { session: null, issue: "Não foi possível verificar sua sessão. Entre novamente." });
        }
      }
      if (!navigator.onLine) {
        if (!confirmed && !snapshot) setAuthIssue("Conecte-se à internet para verificar as permissões desta conta.");
        setLoading(false);
        return;
      }
      try {
        const result = await checkRole(active, true);
        if (current()) accept(active, result);
      } catch (error) {
        if (!current()) return;
        if (!isNetworkFailure(error)) {
          accept(active, { session: null, issue: "Não foi possível verificar sua sessão. Entre novamente." });
        } else if (!confirmed) {
          setAuthIssue("Não foi possível verificar as permissões. Tente novamente quando a conexão voltar.");
        }
      } finally {
        if (current()) setLoading(false);
      }
    };
    const unsubscribe = onAuthStateChanged(auth, (active) => {
      ++requestId;
      setUser(active);
      setSession(null);
      setAuthIssue(null);
      setLoading(Boolean(active));
      if (!active) setLeaving(false);
      if (active) void load(active, true);
    });
    const reconnect = () => { if (auth.currentUser) void load(auth.currentUser, false); };
    window.addEventListener("online", reconnect);
    return () => {
      ++requestId;
      unsubscribe();
      window.removeEventListener("online", reconnect);
    };
  }, [accept]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      role: session?.role ?? null,
      session,
      authIssue,
      loading: loading || leaving,
      logoutIssue,
      signIn: async (email, password) => {
        if (firebaseConfigError) throw new Error(firebaseConfigError);
        await signInWithEmailAndPassword(auth, email, password);
      },
      signOut: leave,
      refreshRole: async () => {
        if (!user) return;
        const result = await checkRole(user, true);
        if (auth.currentUser === user) accept(user, result);
      },
    }),
    [user, session, authIssue, loading, leaving, logoutIssue, accept, leave]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
