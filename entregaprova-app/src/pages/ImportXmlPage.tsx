import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { importXml, type Delivery } from "../api/deliveries.ts";
import { mensagemDoErro } from "../api/client.ts";
import { searchDrivers, type DriverOption } from "../api/users.ts";
import { MAX_XML_MB } from "../config.ts";
import { validarXml } from "../validation.ts";
import type { View } from "../views.ts";

type DriverSearch = { status: "idle" | "loading" } | { status: "error"; message: string } |
  { status: "done"; drivers: DriverOption[] };
const MOTORISTA_OBRIGATORIO = "Selecione o motorista que receberá esta entrega.";

export default function ImportXmlPage({ onNavigate }: { onNavigate: (view: View) => void }) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [query, setQuery] = useState("");
  const [driver, setDriver] = useState<DriverOption>();
  const [search, setSearch] = useState<DriverSearch>({ status: "idle" });
  const searchRequest = useRef<AbortController>();
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [criada, setCriada] = useState<Delivery | null>(null);
  const [formKey, setFormKey] = useState(0);

  useEffect(() => () => searchRequest.current?.abort(), []);

  async function buscarMotoristas() {
    if (!query.trim() || search.status === "loading" || enviando) return;
    const request = new AbortController();
    searchRequest.current?.abort();
    searchRequest.current = request;
    setDriver(undefined);
    setSearch({ status: "loading" });
    const timeout = window.setTimeout(() => {
      if (request.signal.aborted) return;
      request.abort();
      setSearch({ status: "error", message: "A busca demorou a responder. Tente novamente." });
    }, 12_000);
    try {
      const drivers = await searchDrivers(query, request.signal);
      if (!request.signal.aborted) setSearch({ status: "done", drivers });
    } catch (error) {
      if (!request.signal.aborted) setSearch({ status: "error", message: mensagemDoErro(error) });
    } finally {
      window.clearTimeout(timeout);
      if (searchRequest.current === request) searchRequest.current = undefined;
    }
  }

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const escolhido = event.target.files?.[0] ?? null;
    setCriada(null);
    setArquivo(escolhido);
    setErro(escolhido ? validarXml(escolhido) : null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!arquivo) {
      setErro("Escolha um arquivo XML para importar.");
      return;
    }
    if (!driver) {
      setErro(MOTORISTA_OBRIGATORIO);
      return;
    }
    const problema = validarXml(arquivo);
    if (problema) {
      setErro(problema);
      return;
    }
    setErro(null);
    setEnviando(true);
    try {
      const entrega = await importXml(arquivo, driver.uid);
      setCriada(entrega);
      setArquivo(null);
      setFormKey((k) => k + 1); // limpa o campo de arquivo
    } catch (e: unknown) {
      setErro(mensagemDoErro(e));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <>
      <section className="welcome">
        <div>
          <p className="eyebrow">JORNADA 1</p>
          <h1>Importar XML</h1>
          <p className="muted">Envie o XML de uma NF-e 4.00 e atribua a entrega a um motorista.</p>
        </div>
      </section>

      <form className="panel form-panel" onSubmit={handleSubmit} noValidate>
        <label htmlFor="xml">Arquivo XML da NF-e 4.00</label>
        <input key={formKey} id="xml" type="file" accept=".xml,text/xml,application/xml" onChange={handleFile} aria-describedby="xml-dica" />
        <p id="xml-dica" className="hint">Somente XML de NF-e 4.00, até {MAX_XML_MB} MB. CT-e ainda não é aceito pela API.</p>

        <div role="group" aria-label="Seleção de motorista">
          <label htmlFor="driver-search">Nome ou e-mail do motorista</label>
          <div className="driver-search-row">
            <input id="driver-search" type="search" value={query} maxLength={254} autoComplete="off" disabled={enviando}
              onChange={(event) => {
                searchRequest.current?.abort();
                setQuery(event.currentTarget.value);
                setDriver(undefined);
                setSearch({ status: "idle" });
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void buscarMotoristas();
                }
              }} />
            <button type="button" className="button secondary" disabled={!query.trim() || search.status === "loading" || enviando}
              onClick={() => void buscarMotoristas()}>Buscar</button>
          </div>
          {search.status === "loading" && <p className="hint" role="status">Buscando motoristas…</p>}
          {search.status === "error" && <p className="alert error" role="alert">{search.message}</p>}
          {search.status === "done" && (search.drivers.length === 0 ? (
            <p className="hint" role="status">Nenhum motorista encontrado.</p>
          ) : (
            <>
              <label htmlFor="driver-id">Motorista</label>
              <select id="driver-id" value={driver?.uid ?? ""} disabled={enviando} onChange={(event) => {
                setDriver(search.drivers.find(({ uid }) => uid === event.currentTarget.value));
                setErro((current) => current === MOTORISTA_OBRIGATORIO ? null : current);
              }}>
                <option value="">Selecione um motorista</option>
                {search.drivers.map(({ uid, nome, email }) => (
                  <option key={uid} value={uid}>{[nome, email].filter(Boolean).join(" — ") || "Motorista sem nome ou e-mail"}</option>
                ))}
              </select>
              {search.drivers.length === 20 && <p className="hint" role="status">Refine a busca para localizar outro motorista.</p>}
              {driver && <p className="hint" role="status">
                Selecionado{" "}<strong>{driver.nome || "Nome não informado"}</strong>{" · "}{driver.email || "E-mail não informado"}
              </p>}
            </>
          ))}
        </div>

        {erro && (
          <div className="alert error" role="alert">
            <span aria-hidden="true">✕</span> {erro}
          </div>
        )}
        {criada && (
          <div className="alert success" role="status">
            <span aria-hidden="true">✓</span> Entrega criada: NF-e {criada.invoiceNumber} para {criada.recipient}.
          </div>
        )}

        <div className="form-actions">
          <button type="submit" className="button primary" disabled={enviando}>
            {enviando ? "Importando..." : "Importar XML"}
          </button>
          {criada && (
            <button type="button" className="button secondary" onClick={() => onNavigate("entregas")}>
              Ver entregas
            </button>
          )}
        </div>
      </form>
    </>
  );
}
