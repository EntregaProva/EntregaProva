import { useCallback, useState, type FormEvent } from "react";
import { AGING_LABELS, listPendingDeliveries, type PendingFilters, type PendingPage } from "../api/pendingDeliveries.ts";
import DeliveryPagination from "../components/DeliveryPagination.tsx";
import StateMessage from "../components/StateMessage.tsx";
import { useAsyncData } from "../hooks/useAsyncData.ts";
import { infoDoStatus } from "../status.ts";
import "./FinancialPages.css";

const EMPTY_FILTERS: PendingFilters = { embarcadorId: "", status: "", faixaAging: "" };
const CURRENCY = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const DAYS = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const DATE = new Intl.DateTimeFormat("pt-BR");
const money = (value: number) => CURRENCY.format(value);
const days = (value: number) => `${DAYS.format(value)} ${value === 1 ? "dia" : "dias"}`;

function PendingOverview({ totais, resumoPorEmbarcador }: Pick<PendingPage, "totais" | "resumoPorEmbarcador">) {
  const metrics = [
    { title: "Valor retido", value: money(totais.valorRetido) },
    { title: "Entregas pendentes", value: totais.totalPendentes },
    { title: "Aging médio", value: days(totais.agingMedioDias) },
    { title: "Aging máximo", value: days(totais.agingMaximoDias) },
  ];
  return (
    <>
      <dl className="financial-metrics" aria-label="Resumo das pendências filtradas">
        {metrics.map(({ title, value }) => (
          <div className="panel" key={title}><dt>{title}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      <section className="panel financial-section" aria-labelledby="aging-bands">
        <h2 id="aging-bands">Faixas de aging</h2>
        <ul className="financial-bands">
          {totais.faixas.map(({ faixaAging, quantidade, valorRetido }) => (
            <li key={faixaAging}>
              <strong>{AGING_LABELS[faixaAging]}</strong>
              <span>{quantidade} {quantidade === 1 ? "entrega" : "entregas"} · {money(valorRetido)}</span>
            </li>
          ))}
        </ul>
      </section>
      {resumoPorEmbarcador.length > 0 && (
        <section className="panel financial-section" aria-labelledby="aging-shippers">
          <h2 id="aging-shippers">Resumo por embarcador</h2>
          <div className="table-wrap" role="region" tabIndex={0} aria-labelledby="aging-shippers">
            <table>
              <thead><tr>
                <th scope="col">Embarcador</th><th scope="col">Entregas</th><th scope="col">Valor retido</th>
                <th scope="col">Aging médio</th><th scope="col">Aging máximo</th>
              </tr></thead>
              <tbody>{resumoPorEmbarcador.map((row) => (
                <tr key={row.embarcador.id}>
                  <th scope="row">{row.embarcador.nome}<small>{row.embarcador.id}</small></th>
                  <td>{row.totalPendentes}</td><td>{money(row.valorRetido)}</td>
                  <td>{days(row.agingMedioDias)}</td><td>{days(row.agingMaximoDias)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

export default function PendingDeliveriesPage({ refreshSignal }: { refreshSignal?: object }) {
  const [draft, setDraft] = useState(EMPTY_FILTERS);
  const [query, setQuery] = useState({ filters: EMPTY_FILTERS, page: 1 });
  const load = useCallback(async () => ({
    query,
    result: await listPendingDeliveries(query.filters, query.page),
  }), [query]);
  const { data, error, loading, reload } = useAsyncData(load, false, refreshSignal);
  const result = data?.query === query ? data.result : null;
  const waiting = loading || (!error && !result);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setQuery({ filters: draft, page: 1 });
  }

  return (
    <>
      <section className="welcome">
        <div>
          <h1>Pendências de entrega</h1>
          <p className="muted">Acompanhe o valor retido e quantos dias cada entrega está pendente.</p>
        </div>
      </section>
      <form className="panel financial-section" onSubmit={applyFilters} aria-label="Filtrar pendências">
        <div className="financial-fields">
          <label>CNPJ do embarcador
            <input type="text" inputMode="numeric" maxLength={14} pattern="[0-9]{14}"
              placeholder="14 dígitos" value={draft.embarcadorId}
              onChange={(event) => setDraft({ ...draft, embarcadorId: event.target.value })} />
          </label>
          <label>Status
            <select value={draft.status}
              onChange={(event) => setDraft({ ...draft, status: event.target.value as PendingFilters["status"] })}>
              <option value="">Todos</option>
              {(["PENDENTE", "COMPROVADO", "REJEITADO"] as const).map((status) => (
                <option key={status} value={status}>{infoDoStatus(status).label}</option>
              ))}
            </select>
          </label>
          <label>Faixa de aging
            <select value={draft.faixaAging}
              onChange={(event) => setDraft({ ...draft, faixaAging: event.target.value as PendingFilters["faixaAging"] })}>
              <option value="">Todas</option>
              {Object.entries(AGING_LABELS).map(([value, title]) => <option key={value} value={value}>{title}</option>)}
            </select>
          </label>
        </div>
        <div className="form-actions">
          <button type="submit" className="button primary">Aplicar filtros</button>
          <button type="button" className="button secondary" onClick={() => {
            setDraft(EMPTY_FILTERS);
            setQuery({ filters: EMPTY_FILTERS, page: 1 });
          }}>Limpar filtros</button>
        </div>
      </form>
      {waiting && <StateMessage kind="loading" message="Carregando pendências..." />}
      {!waiting && error && <StateMessage kind="error" message={error} onRetry={reload} />}
      {!waiting && result && (
        <>
          <PendingOverview totais={result.totais} resumoPorEmbarcador={result.resumoPorEmbarcador} />
          <section className="panel financial-section" aria-labelledby="aging-deliveries">
            <h2 id="aging-deliveries">Entregas pendentes</h2>
            {result.itens.length === 0 ? <StateMessage kind="empty" message="Nenhuma pendência nesta página." /> : (
              <div className="table-wrap" role="region" tabIndex={0} aria-labelledby="aging-deliveries">
                <table>
                  <thead><tr>
                    <th scope="col">Chave da NF-e</th><th scope="col">Embarcador</th><th scope="col">Status</th>
                    <th scope="col">Pendente desde</th><th scope="col">Aging</th><th scope="col">Valor retido</th>
                  </tr></thead>
                  <tbody>{result.itens.map((item) => {
                    const status = infoDoStatus(item.status);
                    return (
                      <tr key={item.entregaId}>
                        <th scope="row" className="financial-key">{item.chaveAcesso}</th>
                        <td>{item.embarcador.nome}</td><td><span className={`status ${status.css}`}>{status.label}</span></td>
                        <td><time dateTime={item.pendenteDesde}>{DATE.format(new Date(item.pendenteDesde))}</time></td>
                        <td>{days(item.agingDias)}<small>{AGING_LABELS[item.faixaAging]}</small></td>
                        <td>{money(item.valorRetido)}</td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
            )}
            <DeliveryPagination page={result.pagina}
              previous={result.pagina > 1 ? () => setQuery({ ...query, page: result.pagina - 1 }) : undefined}
              next={result.pagina * result.tamanhoPagina < result.total
                ? () => setQuery({ ...query, page: result.pagina + 1 }) : undefined} />
          </section>
        </>
      )}
    </>
  );
}
