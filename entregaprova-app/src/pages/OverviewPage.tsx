import { getDeliverySummary, type Delivery, type DeliverySummary } from "../api/deliveries.ts";
import Icon, { type IconName } from "../components/Icon.tsx";
import StateMessage from "../components/StateMessage.tsx";
import { useAuth } from "../auth/useAuth.ts";
import type { AppRole } from "../auth/roleSession.ts";
import { useAsyncData } from "../hooks/useAsyncData.ts";
import { useDeliveryPages } from "../hooks/useDeliveryPages.ts";
import { formatarDataHora } from "../format.ts";
import { infoDoStatus } from "../status.ts";
import type { View } from "../views.ts";
import "./OverviewPage.css";

type Action = { view: View; title: string; description: string; icon: IconName };
type OverviewRole = Exclude<AppRole, "financeiro">;

function acoesParaPapel(role: OverviewRole, pendentes: number, conferencia: number): Action[] {
  if (role === "driver") {
    return [
      { view: "capturar", title: "Registrar comprovante", description: pendentes ? `${pendentes} entrega(s) precisam de foto.` : "Envie a foto e os dados de recebimento.", icon: "camera" },
      { view: "entregas", title: "Ver minhas entregas", description: "Consulte o status das entregas atribuídas a você.", icon: "deliveries" },
    ];
  }
  return [
    { view: "importar", title: "Importar NF-e", description: "Envie um XML e prepare novas entregas.", icon: "document" },
    { view: "conferir", title: "Conferir comprovantes", description: conferencia ? `${conferencia} comprovante(s) aguardam conferência.` : "Revise os comprovantes recebidos.", icon: "review" },
  ];
}

function resumoDeStatus(summary: DeliverySummary | null) {
  const status = summary?.porStatus;
  return [
    { label: "Total de entregas", value: summary?.total, icon: "deliveries" as const, tone: "blue" },
    { label: "Aguardando comprovante", value: status && status.PENDENTE + status.REJEITADO, icon: "camera" as const, tone: "amber" },
    { label: "Aguardando conferência", value: status?.COMPROVADO, icon: "review" as const, tone: "violet" },
    { label: "Conferidas", value: status?.CONFERIDO, icon: "check" as const, tone: "green" },
  ];
}

function RecentDelivery({ delivery }: { delivery: Delivery }) {
  const status = infoDoStatus(delivery.status);
  return (
    <li className="overview-delivery">
      <span className={`overview-delivery-icon ${status.css}`} aria-hidden="true"><Icon name="document" size={18} /></span>
      <span className="overview-delivery-main">
        <strong>NF-e {delivery.invoiceNumber || "—"}</strong>
        <small>{delivery.recipient || "Destinatário não informado"}</small>
      </span>
      <span className={`status ${status.css}`}>{status.label}</span>
      <time dateTime={delivery.createdAt}>{formatarDataHora(delivery.createdAt)}</time>
    </li>
  );
}

export default function OverviewPage({ role, onNavigate, refreshSignal }: {
  role: OverviewRole;
  onNavigate: (view: View) => void;
  refreshSignal?: object;
}) {
  const { user } = useAuth();
  const { data, error, loading, reload } = useDeliveryPages(undefined, undefined, refreshSignal);
  const summary = useAsyncData(getDeliverySummary, false, refreshSignal);
  const deliveries = data ?? [];
  const metrics = resumoDeStatus(summary.data);
  const status = summary.data?.porStatus;
  const pendentes = status ? status.PENDENTE + status.REJEITADO : 0;
  const conferencia = status?.COMPROVADO ?? 0;
  const actions = acoesParaPapel(role, pendentes, conferencia);
  const mainAction = role === "driver"
    ? (pendentes ? actions[0] : actions[1])
    : (conferencia ? actions[1] : actions[0]);
  const firstName = user?.displayName?.trim().split(/\s+/)[0];

  return (
    <div className="overview-page">
      <section className="overview-welcome">
        <div className="overview-welcome-copy">
          <p className="overview-kicker">PAINEL DA OPERAÇÃO</p>
          <h1>{firstName ? `Olá, ${firstName}` : "Visão geral"}</h1>
          <p>Acompanhe cada entrega e encontre a próxima etapa da sua rotina.</p>
        </div>
        <button type="button" className="overview-welcome-action" onClick={() => onNavigate(mainAction.view)}>
          {role === "driver" ? "Continuar minhas entregas" : mainAction.title}
          <Icon name="arrow" size={18} />
        </button>
        <div className="overview-welcome-mark" aria-hidden="true"><Icon name="route" size={116} /></div>
      </section>

      <section className="overview-metrics" aria-label="Resumo das entregas" aria-busy={summary.loading}>
        {metrics.map((metric) => (
          <article className="overview-metric" key={metric.label}>
            <span className={`overview-metric-icon ${metric.tone}`}><Icon name={metric.icon} size={19} /></span>
            <div><p>{metric.label}</p><strong>{metric.value?.toLocaleString("pt-BR") ?? "—"}</strong></div>
          </article>
        ))}
      </section>
      {summary.loading && !summary.data && <StateMessage kind="loading" message="Carregando os indicadores..." />}
      {summary.error && <StateMessage kind="error" message={`Indicadores indisponíveis. ${summary.error}`} onRetry={summary.reload} />}

      <div className="overview-content-grid">
        <section className="overview-panel overview-recent-panel" aria-labelledby="overview-recent-title">
          <header className="overview-panel-head">
            <div><p className="overview-eyebrow">MOVIMENTAÇÃO</p><h2 id="overview-recent-title">Entregas recentes</h2></div>
            <button type="button" className="overview-subtle-button" onClick={() => onNavigate("entregas")}>Ver lista completa <Icon name="arrow" size={16} /></button>
          </header>
          {loading && <StateMessage kind="loading" message="Carregando suas entregas..." />}
          {!loading && error && <StateMessage kind="error" message={error} onRetry={reload} />}
          {!loading && !error && deliveries.length === 0 && (
            <div className="overview-empty">
              <span><Icon name="document" size={23} /></span>
              <div><strong>Nenhuma entrega para mostrar</strong><p>Quando uma entrega for importada ou atribuída, ela aparecerá aqui.</p></div>
            </div>
          )}
          {!loading && !error && deliveries.length > 0 && (
            <ul className="overview-delivery-list">
              {deliveries.slice(0, 5).map((delivery) => <RecentDelivery key={delivery.id} delivery={delivery} />)}
            </ul>
          )}
        </section>

        <aside className="overview-panel overview-actions-panel" aria-labelledby="overview-actions-title">
          <header className="overview-panel-head">
            <div><p className="overview-eyebrow">PRÓXIMA ETAPA</p><h2 id="overview-actions-title">Ações da sua rotina</h2></div>
          </header>
          <button type="button" className="overview-primary-action" onClick={() => onNavigate(mainAction.view)}>
            <span className="overview-action-icon"><Icon name={mainAction.icon} size={20} /></span>
            <span><strong>{mainAction.title}</strong><small>{mainAction.description}</small></span>
            <Icon className="overview-action-arrow" name="arrow" size={17} />
          </button>
          <div className="overview-secondary-actions">
            {actions.filter((action) => action.view !== mainAction.view).map((action) => (
              <button type="button" key={action.view} onClick={() => onNavigate(action.view)}>
                <Icon name={action.icon} size={17} /><span>{action.title}</span><Icon className="overview-action-arrow" name="arrow" size={15} />
              </button>
            ))}
          </div>
          <div className="overview-flow-note"><Icon name="route" size={18} /><p><strong>Do documento à conferência</strong><span>As etapas ficam conectadas ao registro da entrega.</span></p></div>
        </aside>
      </div>
    </div>
  );
}
