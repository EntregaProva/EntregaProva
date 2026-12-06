import http from "k6/http";
import { check, fail, sleep } from "k6";
import { b64decode } from "k6/encoding";
import exec from "k6/execution";

const local = /^http:\/\/(?:127\.0\.0\.1|localhost):\d+$/;
const api = __ENV.BASE_URL || "http://127.0.0.1:3000";
const auth = __ENV.AUTH_EMULATOR_URL || "http://127.0.0.1:9099";
if (!local.test(api) || !local.test(auth)) throw new Error("Use a API local e o emulador de Auth com dados sintéticos.");

const perfis = {
  smoke: [{ duration: "10s", target: 2 }],
  carga: [{ duration: "30s", target: 10 }, { duration: "2m", target: 10 }, { duration: "20s", target: 0 }],
  estresse: [{ duration: "1m", target: 20 }, { duration: "1m", target: 40 }, { duration: "20s", target: 0 }],
  pico: [{ duration: "30s", target: 5 }, { duration: "5s", target: 40 }, { duration: "30s", target: 40 },
    { duration: "10s", target: 0 }],
  resistencia: [{ duration: "1m", target: 10 }, { duration: "30m", target: 10 }, { duration: "1m", target: 0 }],
};
const perfil = __ENV.PERFIL || "carga";
if (!Object.prototype.hasOwnProperty.call(perfis, perfil)) throw new Error("Perfil de carga desconhecido.");

export const options = {
  scenarios: {
    envio: { executor: "ramping-vus", startVUs: 1, stages: perfis[perfil], gracefulRampDown: "20s" },
  },
  thresholds: {
    "checks": ["rate>0.99"],
    "http_req_failed{fluxo:upload}": ["rate<0.01"],
    "http_req_duration{fluxo:upload}": ["p(95)<1500", "p(99)<3000"],
    "http_req_duration{fluxo:leitura}": ["p(95)<800", "p(99)<1600"],
  },
  summaryTrendStats: ["avg", "med", "p(95)", "p(99)", "max"],
};

const fixture = b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+lmXQAAAAASUVORK5CYII=");
let token;
function identity() {
  if (token) return token;
  const response = http.post(`${auth}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=emulator-key`, JSON.stringify({
    email: "seed-driver-a1@example.test", password: "Teste@123", returnSecureToken: true,
  }), { headers: { "Content-Type": "application/json" }, tags: { fluxo: "setup" } });
  if (response.status !== 200) fail("Execute o seed no emulador local.");
  token = response.json("idToken");
  return token;
}

export function setup() { return { run: Date.now().toString(36) }; }

export default function ({ run }) {
  const attempt = `ct_${run}_${exec.vu.idInTest}_${exec.scenario.iterationInTest}`;
  const headers = { Authorization: `Bearer ${identity()}`, "Idempotency-Key": attempt };
  const multipart = {
    identificacaoDocumento: `Comprovante sintético ${attempt}`,
    recebedorNome: "Recebedor sintético",
    dataHoraEntrega: new Date().toISOString(),
    file: http.file(fixture, "sintetico.png", "image/png"),
  };
  const url = `${api}/api/v1/deliveries/proofs`;
  const first = http.post(url, multipart, { headers, tags: { fluxo: "upload", name: "envio" } });
  if (check(first, { "envio aceito": response => response.status === 200 })) {
    const duplicate = http.post(url, multipart, { headers, tags: { fluxo: "upload", name: "retry" } });
    const id = first.json("id");
    check(duplicate, { "retry preserva entrega e hash": response => response.status === 200 &&
      response.json("id") === id && response.json("comprovante.sha256") === first.json("comprovante.sha256") });
    if (id) {
      const detail = http.get(`${api}/api/v1/deliveries/${id}`, { headers, tags: { fluxo: "leitura", name: "detalhe" } });
      check(detail, { "entrega registrada": response => response.status === 200 && response.json("status") === "COMPROVADO" });
    }
  }
  sleep(1);
}
