import { useEffect, useMemo, useState } from "react";
import AuthProvider from "./auth/AuthProvider.tsx";
import { useAuth } from "./auth/useAuth.ts";
import Sidebar from "./components/Sidebar.tsx";
import StateMessage from "./components/StateMessage.tsx";
import ProofQueueStatus from "./components/ProofQueueStatus.tsx";
import { proofScope } from "./offline/proofStore.ts";
import { useProofQueue } from "./offline/useProofQueue.ts";
import TopBar from "./components/TopBar.tsx";
import CapturePage from "./pages/CapturePage.tsx";
import DeliveriesPage from "./pages/DeliveriesPage.tsx";
import ImportXmlPage from "./pages/ImportXmlPage.tsx";
import LoginPage from "./pages/LoginPage.tsx";
import OverviewPage from "./pages/OverviewPage.tsx";
import RegisterUserPage from "./pages/RegisterUserPage.tsx";
import ReviewPage from "./pages/ReviewPage.tsx";
import { VIEWS_BY_ROLE, type View } from "./views.ts";
import "./components/AppShell.css";
import "./components/InstalledApp.css";

function Shell() {
  const { user, role, session, authIssue, loading, signOut } = useAuth();
  const captureSession = role === "driver" || role === "admin" ? session : null;
  const queue = useProofQueue(captureSession);
  const [view, setView] = useState<View>("visao");
  const allowedViews = useMemo<readonly View[]>(() => role ? VIEWS_BY_ROLE[role] : [], [role]);

  useEffect(() => {
    if (allowedViews.length && !allowedViews.includes(view)) setView(allowedViews[0]);
  }, [allowedViews, view]);

  if (loading) {
    return (
      <div className="login-wrap">
        <StateMessage kind="loading" message="Verificando sua sessão..." />
      </div>
    );
  }
  if (!user) return <LoginPage user={null} />;
  if (authIssue) {
    return (
      <div className="login-wrap">
        <div className="panel form-panel">
          <div className="alert error" role="alert">{authIssue}</div>
          <button type="button" className="button secondary" onClick={() => void signOut()}>Sair</button>
        </div>
      </div>
    );
  }
  if (!role) return <LoginPage user={user} />;

  const navigate = (next: View) => {
    if (allowedViews.includes(next)) setView(next);
  };

  return (
    <>
      <Sidebar view={view} role={role} onNavigate={navigate} />
      <main className="main">
        <TopBar view={view} />
        {captureSession && <ProofQueueStatus queue={queue} />}
        {view === "visao" && <OverviewPage onNavigate={navigate} />}
        {view === "entregas" && <DeliveriesPage onNavigate={navigate} />}
        {view === "importar" && role !== "driver" && <ImportXmlPage onNavigate={navigate} />}
        {view === "capturar" && captureSession && <CapturePage key={proofScope(captureSession)} onNavigate={navigate} session={captureSession} queue={queue} />}
        {view === "conferir" && role !== "driver" && <ReviewPage onNavigate={navigate} />}
        {view === "usuarios" && role === "admin" && <RegisterUserPage />}
        <footer>© 2026 EntregaProva · Da entrega à comprovação, sem perder o controle.</footer>
      </main>
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Shell />
    </AuthProvider>
  );
}
