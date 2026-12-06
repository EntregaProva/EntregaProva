import { useEffect } from "react";
import AuthProvider from "./auth/AuthProvider.tsx";
import { useAuth } from "./auth/useAuth.ts";
import AccountPrivacy from "./components/AccountPrivacy.tsx";
import ProofQueueStatus from "./components/ProofQueueStatus.tsx";
import PwaUpdate from "./components/PwaUpdate.tsx";
import Sidebar from "./components/Sidebar.tsx";
import StateMessage from "./components/StateMessage.tsx";
import TopBar from "./components/TopBar.tsx";
import { proofScope } from "./offline/proofStore.ts";
import { useProofQueue } from "./offline/useProofQueue.ts";
import CapturePage from "./pages/CapturePage.tsx";
import DeliveriesPage from "./pages/DeliveriesPage.tsx";
import DeliveryDetailsPage from "./pages/DeliveryDetailsPage.tsx";
import ImportXmlPage from "./pages/ImportXmlPage.tsx";
import LoginPage from "./pages/LoginPage.tsx";
import OverviewPage from "./pages/OverviewPage.tsx";
import PendingDeliveriesPage from "./pages/PendingDeliveriesPage.tsx";
import ProofPackagesPage from "./pages/ProofPackagesPage.tsx";
import RegisterUserPage from "./pages/RegisterUserPage.tsx";
import ReviewPage from "./pages/ReviewPage.tsx";
import { useAppRoute, type Navigate } from "./routing.ts";
import { TITULO, VIEWS_BY_ROLE, type View } from "./views.ts";
import "./components/AppShell.css";

const help = {
  admin: "Cadastre os usuários da operação e importe as notas. Confira as entregas e consulte as pendências.",
  operator: "Importe uma NF-e, escolha o motorista e use a fila de conferência quando o canhoto chegar.",
  driver: "Abra Capturar, escolha a entrega, fotografe o canhoto e confirme o envio. Se estiver sem conexão, acompanhe a fila.",
  financeiro: "Use Pendências para acompanhar os valores e Pacotes para exportar entregas já conferidas.",
};

function Shell() {
  const { user, role, session, authIssue, loading, logoutIssue, signOut } = useAuth();
  const captureSession = role === "driver" || role === "admin" ? session : null;
  const queue = useProofQueue(loading ? null : captureSession);
  const { route, go, beforeLeave, confirmLeave } = useAppRoute();
  const allowed: readonly View[] = role ? VIEWS_BY_ROLE[role] : [];
  const routeAllowed = route && allowed.includes(route.view);
  const first = allowed[0];
  const view = routeAllowed ? route.view : first;
  const deliveryId = routeAllowed ? route.deliveryId : undefined;

  useEffect(() => {
    if (!loading && !authIssue && first && !routeAllowed) go(first, undefined, true, true);
  }, [loading, authIssue, first, routeAllowed, go]);

  useEffect(() => {
    document.title = view && !loading && !authIssue
      ? (view === "entregas" && deliveryId ? "Detalhes da entrega" : TITULO[view]) + " | EntregaProva"
      : "EntregaProva | Painel de entregas";
  }, [view, deliveryId, loading, authIssue]);

  const navigate: Navigate = (next, id, replace) => {
    if (allowed.includes(next)) go(next, id, replace);
  };

  let content;
  if (loading) {
    content = <div className="login-wrap"><StateMessage kind="loading" message="Verificando sua sessão..." /></div>;
  } else if (authIssue && user) {
    content = (
      <div className="login-wrap">
        <div className="panel form-panel">
          <div className="alert error" role="alert">{authIssue}</div>
          <button type="button" className="button secondary" onClick={() => void signOut()}>Sair</button>
        </div>
      </div>
    );
  } else if (!user || !role || !view) {
    content = <LoginPage user={user} />;
  } else {
    content = (
      <>
        <Sidebar view={view} role={role} onNavigate={navigate} />
        <main className="main">
          <TopBar view={view} />
          {logoutIssue && <div className="alert error" role="alert">{logoutIssue}</div>}
          {captureSession && <ProofQueueStatus queue={queue} />}
          {view === "visao" && session && role !== "financeiro" && (
            <OverviewPage key={JSON.stringify([session.tenantId, session.uid, role])} role={role}
              onNavigate={navigate} refreshSignal={queue.resolution} />
          )}
          {view === "entregas" && (deliveryId
            ? <DeliveryDetailsPage key={deliveryId} id={deliveryId} onNavigate={navigate}
              refreshSignal={queue.resolution?.deliveryId === deliveryId ? queue.resolution : undefined} />
            : <DeliveriesPage onNavigate={navigate} refreshSignal={queue.resolution} />)}
          {view === "importar" && session && <ImportXmlPage key={JSON.stringify([session.tenantId, session.uid])}
            onNavigate={navigate} />}
          {view === "capturar" && captureSession && <CapturePage key={proofScope(captureSession)}
            onNavigate={navigate} deliveryId={deliveryId} beforeLeave={beforeLeave} session={captureSession} queue={queue} />}
          {view === "conferir" && <ReviewPage onNavigate={navigate} deliveryId={deliveryId} />}
          {view === "pendencias" && session && <PendingDeliveriesPage key={proofScope(session)} refreshSignal={queue.resolution} />}
          {view === "pacotes" && session && <ProofPackagesPage key={proofScope(session)} scope={proofScope(session)} />}
          {view === "usuarios" && <RegisterUserPage />}
          <footer>
            <details className="workflow-help">
              <summary>Como usar o painel</summary>
              <p>{help[role]}</p>
              <a href="/conta.html#suporte">Obter suporte</a>
            </details>
            <AccountPrivacy key={user.uid} user={user} /> <a href="/conta.html">Privacidade e suporte</a>
          </footer>
        </main>
      </>
    );
  }

  return <>{content}{user && !loading && (authIssue || !role) &&
    <div className="form-actions"><AccountPrivacy key={user.uid} user={user} /></div>}{logoutIssue && (authIssue || !role) &&
    <div className="alert error" role="alert">{logoutIssue}</div>}<PwaUpdate confirmLeave={confirmLeave} /></>;
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
