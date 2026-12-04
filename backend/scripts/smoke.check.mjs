import { test } from "node:test";
import assert from "node:assert/strict";
import { smoke, verifyProofMedia } from "./smoke.mjs";
import { deployRender } from "./deploy-render.mjs";
import { checkWebConfig } from "../../infra/deploy/check-web-config.mjs";
import { cleanupProofs } from "./cleanup-proofs.mjs";
import { verifyJourney } from "./verify-journey.mjs";

test("smoke exige JSON da API e SHA da revisão candidata", async () => {
  const valid = async url => Response.json(url.endsWith("healthz")
    ? { status: "ok", service: "entregaprova-api", revision: "sha-esperado" } : { status: "ready" });
  assert.equal((await smoke("https://candidate.example", "sha-esperado", valid)).length, 2);
  await assert.rejects(smoke("https://candidate.example", "sha-errado", valid), /outra revisão/);
  await assert.rejects(smoke("https://candidate.example", undefined, async () => new Response("<html>SPA</html>")), /Content-Type/);
  await assert.rejects(smoke("https://candidate.example", undefined, async () => Response.json({ status: "unavailable" }, { status: 503 })), /503/);
});

test("confere validade e leitura da URL assinada sem repassar o token da API", async () => {
  const arquivoUrl = "https://storage.example/comprovante?token=synthetic";
  const proof = { statusArquivo: "DISPONIVEL", arquivoDisponivel: true, arquivoUrl,
    expiraEm: new Date(Date.now() + 30_000).toISOString() };
  const fetcher = async (url, init) => {
    assert.equal(url.href, arquivoUrl);
    assert.equal(new Headers(init.headers).get("range"), "bytes=0-0");
    assert.equal(new Headers(init.headers).get("authorization"), null);
    return new Response(new Uint8Array([255]), { status: 206, headers: { "Content-Type": "image/jpeg" } });
  };
  assert.equal((await verifyProofMedia(proof, fetcher)).status, 206);
  await assert.rejects(verifyProofMedia({ ...proof, expiraEm: "2000-01-01T00:00:00.000Z" }, fetcher), /acesso válido/);
  await assert.rejects(verifyProofMedia(proof, async () => new Response(null, { status: 404 })), /HTTP 404/);
  await assert.rejects(verifyProofMedia(proof, async () => { throw new Error(arquivoUrl); }),
    error => error.message.includes("Falha de conexão") && !error.message.includes(arquivoUrl));
});

test("Render solicita o SHA aprovado e espera a revisão nova, sem confundir hook com deploy pronto", async () => {
  const revision = "a".repeat(40);
  const env = { RENDER_DEPLOY_HOOK_URL: "https://api.render.com/deploy/srv-synthetic?key=synthetic", TARGET_API_URL: "https://api.example", EXPECTED_API_REVISION: revision };
  let ready = false;
  let calls = 0;
  const fetcher = async (url, init) => {
    calls++;
    if (init.method === "POST") {
      assert.equal(new URL(url).searchParams.get("ref"), revision);
      return Response.json({}, { status: 202 });
    }
    return Response.json(String(url).endsWith("healthz")
      ? { status: "ok", service: "entregaprova-api", revision: ready ? revision : "old" }
      : { status: "ready" });
  };
  assert.equal((await deployRender(env, fetcher, async () => { ready = true; })).length, 2);
  assert.equal(calls, 4);
  await assert.rejects(deployRender(env, async () => new Response("", { status: 401 })), /recusou deploy/);
  await assert.rejects(deployRender(env, async () => { throw new Error(env.RENDER_DEPLOY_HOOK_URL); }), error => !error.message.includes("synthetic"));
});

test("jornada verifica a revisão, confere o comprovante e valida o ZIP do financeiro", async () => {
  const tenantId = "homologacao-smoke";
  const token = role => `fake.${Buffer.from(JSON.stringify({ tenantId, role, sub: role })).toString("base64url")}.fake`;
  const env = {
    TARGET_API_URL: "https://api.example",
    EXPECTED_API_REVISION: "a".repeat(40),
    TEST_SMOKE_TENANT: tenantId,
    TEST_OPERATOR_TOKEN: token("operator"),
    TEST_DRIVER_TOKEN: token("driver"),
    TEST_FINANCE_TOKEN: token("financeiro"),
    SMOKE_WRITE_ENABLED: "true",
  };
  const signedUrl = "https://storage.example/comprovante?token=synthetic";
  const packageId = "12345678-1234-1234-1234-123456789abc";
  const packageRoute = `/api/v1/pacotes-comprovacao/${packageId}`;
  const enviadoEm = "2026-12-01T12:00:00.000Z";
  let route, photo, key, idempotencyKey;
  const steps = [
    (url) => {
      assert.equal(url.pathname, "/healthz");
      return Response.json({ status: "ok", service: "entregaprova-api", revision: env.EXPECTED_API_REVISION });
    },
    (url) => {
      assert.equal(url.pathname, "/readyz");
      return Response.json({ status: "ready" });
    },
    (url, init) => {
      assert.equal(url.pathname, "/api/v1/entregas/xml");
      assert.equal(init.headers.Authorization, `Bearer ${env.TEST_OPERATOR_TOKEN}`);
      const { xmlContent, driverId } = JSON.parse(init.body);
      key = /Id="NFe(\d{44})"/.exec(xmlContent)?.[1];
      assert.ok(key);
      assert.equal(driverId, "driver");
      route = `/api/v1/entregas/${key}`;
      return Response.json({}, { status: 201 });
    },
    async (url, init) => {
      assert.equal(url.pathname, `${route}/comprovantes`);
      assert.equal(init.headers.Authorization, `Bearer ${env.TEST_DRIVER_TOKEN}`);
      idempotencyKey = init.headers["Idempotency-Key"];
      assert.ok(idempotencyKey);
      photo = await init.body.get("foto").arrayBuffer();
      return Response.json({ id: key, status: "COMPROVADO", comprovante: { enviadoEm } });
    },
    async (url, init) => {
      assert.equal(url.pathname, `${route}/comprovantes`);
      assert.equal(init.headers["Idempotency-Key"], idempotencyKey);
      assert.deepEqual(await init.body.get("foto").arrayBuffer(), photo);
      return Response.json({ id: key, status: "COMPROVADO", comprovante: { enviadoEm } });
    },
    (url) => {
      assert.equal(url.pathname, route);
      return Response.json({ status: "COMPROVADO", comprovante: { arquivoDisponivel: true, arquivoUrl: signedUrl } });
    },
    (url, init) => {
      assert.equal(url.href, signedUrl);
      assert.equal(new Headers(init.headers).has("authorization"), false);
      return new Response(photo);
    },
    (url, init) => {
      assert.equal(url.pathname, `${route}/conferencia`);
      const { decisao, motivo } = JSON.parse(init.body);
      assert.equal(decisao, "REJEITAR");
      assert.ok(motivo);
      return Response.json({ status: "REJEITADO", conferencia: { motivoRejeicao: motivo } });
    },
    (url, init) => {
      assert.equal(url.pathname, "/api/v1/pendencias");
      assert.equal(url.searchParams.get("status"), "REJEITADO");
      assert.equal(url.searchParams.get("embarcadorId"), key.slice(6, 20));
      assert.equal(init.headers.Authorization, `Bearer ${env.TEST_FINANCE_TOKEN}`);
      return Response.json({
        itens: [{ entregaId: key, faixaAging: "ATE_3_DIAS" }],
        totais: { totalPendentes: 1, valorRetido: 10 },
      });
    },
    (url, init) => {
      assert.equal(url.pathname, `${route}/comprovantes`);
      assert.notEqual(init.headers["Idempotency-Key"], idempotencyKey);
      return Response.json({ status: "COMPROVADO" });
    },
    (url, init) => {
      assert.equal(url.pathname, `${route}/conferencia`);
      assert.deepEqual(JSON.parse(init.body), { decisao: "APROVAR" });
      return Response.json({ status: "CONFERIDO" });
    },
    (url, init) => {
      assert.equal(url.pathname, "/api/v1/pacotes-comprovacao");
      assert.equal(init.headers.Authorization, `Bearer ${env.TEST_FINANCE_TOKEN}`);
      assert.deepEqual(JSON.parse(init.body), { embarcadorId: key.slice(6, 20), entregaIds: [key], formato: "ZIP" });
      return Response.json({ id: packageId, status: "PROCESSANDO" }, { status: 202 });
    },
    url => {
      assert.equal(url.pathname, packageRoute);
      return Response.json({ status: "PROCESSANDO" });
    },
    url => {
      assert.equal(url.pathname, packageRoute);
      return Response.json({ status: "PRONTO", urlDownload: `${packageRoute}/arquivo?signature=synthetic` });
    },
    (url, init) => {
      assert.equal(url.pathname, `${packageRoute}/arquivo`);
      assert.equal(new Headers(init.headers).has("authorization"), false);
      const files = {
        [`fotos/${key}.png`]: new Uint8Array(photo),
        "resumo.json": Buffer.from(JSON.stringify({ id: packageId, quantidadeEntregas: 1, entregas: [{ id: key }] })),
      };
      const arquivos = Object.entries(files).map(([arquivo, bytes]) =>
        ({ arquivo, sha256: createHash("sha256").update(bytes).digest("hex") }));
      files["manifesto.json"] = Buffer.from(JSON.stringify({ algoritmo: "SHA-256", arquivos }));
      return new Response(zipSync(files), { headers: { "Content-Type": "application/zip" } });
    },
  ];
  const fetcher = async (url, init) => {
    const step = steps.shift();
    assert.ok(step);
    return step(new URL(url), init);
  };

  await assert.rejects(verifyJourney({ ...env, SMOKE_WRITE_ENABLED: "false" }, fetcher), /tenant dedicado/);
  assert.equal(steps.length, 15);
  await verifyJourney(env, fetcher, () => {}, { verifyPackage: true, wait: async () => {} });
  assert.equal(steps.length, 0);
});

test("Hosting exige URL Render explícita e configuração Firebase real", () => {
  const valid = { VITE_FIREBASE_PROJECT_ID: "real-project", VITE_FIREBASE_API_KEY: "web-key", VITE_API_URL: "https://api.example" };
  checkWebConfig(valid);
  assert.throws(() => checkWebConfig({ ...valid, VITE_API_URL: "" }));
  assert.throws(() => checkWebConfig({ ...valid, VITE_API_URL: "http://localhost:3000" }));
  assert.throws(() => checkWebConfig({ ...valid, VITE_FIREBASE_PROJECT_ID: "demo-entregaprova" }));
});

test("retenção simula por padrão, remove só fotos vencidas e interrompe em falha de listagem", async () => {
  const now = Date.parse("2026-11-06T12:00:00Z");
  const base = `tenants/tenant-a/deliveries/${"1".repeat(44)}/proofs`;
  const expired = "a".repeat(64);
  const folders = new Map([
    ["tenants", [{ name: "tenant-a", id: null }]],
    ["tenants/tenant-a", [{ name: "deliveries", id: null }]],
    ["tenants/tenant-a/deliveries", [{ name: "1".repeat(44), id: null }]],
    [`tenants/tenant-a/deliveries/${"1".repeat(44)}`, [{ name: "proofs", id: null }]],
    [base, [
      { name: expired, id: "expired", created_at: "2026-08-01T00:00:00Z" },
      { name: "b".repeat(64), id: "recent", created_at: "2026-11-01T00:00:00Z" },
      { name: "other-file.txt", id: "other", created_at: "2026-08-01T00:00:00Z" },
    ]],
  ]);
  const removed = [];
  let fail = false;
  const client = { storage: {
    getBucket: async () => ({ data: { public: false } }),
    from: () => ({
      list: async prefix => fail ? { error: new Error("offline") } : { data: folders.get(prefix) || [] },
      remove: async paths => { removed.push(...paths); return { error: null }; },
    }),
  } };
  assert.equal((await cleanupProofs(client, "proofs", { now })).expired, 1);
  assert.equal(removed.length, 0);
  await cleanupProofs(client, "proofs", { now, apply: true });
  assert.deepEqual(removed, [`${base}/${expired}`]);
  fail = true;
  await assert.rejects(cleanupProofs(client, "proofs", { now, apply: true }), /listagem|listar/);
  assert.equal(removed.length, 1);
});
import { createHash } from "node:crypto";
import { zipSync } from "fflate";
