import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { emulatorsReady, emulatorFixture } from "./firebase.fixture.js";
import { jpeg, key, xml } from "../helpers.js";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { unzipSync, strFromU8 } from "fflate";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

if (process.env.CI && !emulatorsReady) throw new Error("CI precisa exercitar Auth, Firestore e Storage emulados");

describe.skipIf(!emulatorsReady)("Integração real Auth + Firestore + Storage emulados", () => {
  let f: Awaited<ReturnType<typeof emulatorFixture>>;
  beforeAll(async () => { f = await emulatorFixture(); }, 60_000);
  beforeEach(async () => { await f.clear(); }, 30_000);
  afterAll(async () => { if (f) await f.dispose(); }, 30_000);
  const importNote = () => request(f.app).post("/api/v1/entregas/xml").auth(f.tokens.operator, { type: "bearer" })
    .send({ xmlContent: xml(), driverId: f.driverId });
  const proof = () => request(f.app).post(`/api/v1/entregas/${key}/comprovantes`).auth(f.tokens.driver, { type: "bearer" })
    .set("Idempotency-Key", "integration-proof").field("recebedor", "RECEBEDOR SINTETICO")
    .field("dataHora", "2026-11-05T10:00:00-03:00").attach("foto", jpeg, { filename: "foto.jpg", contentType: "image/jpeg" });
  const standalone = (token = f.tokens.driver, attempt = "standalone") =>
    request(f.app).post("/api/v1/deliveries/proofs").auth(token, { type: "bearer" })
      .set("Idempotency-Key", attempt).field("recebedorNome", "Recebedor Sintético")
      .field("dataHoraEntrega", "2026-12-05T11:00:00.000Z");
  const attach = (upload: ReturnType<typeof standalone>, contents = jpeg) =>
    upload.attach("file", contents, { filename: "foto.jpg", contentType: "image/jpeg" });

  it("registra canhoto sem chave, repete a tentativa, pagina e confere pelo ID avulso", async () => {
    expect((await importNote()).status).toBe(201);
    const send = () => attach(standalone().field("identificacaoDocumento", "NF 87 / Rota B").field("destinatario", "Cliente sintético"));
    const created = await send();
    expect(created.status).toBe(200);
    expect(created.body.id).toMatch(/^avulso_[a-f0-9-]{36}$/);
    expect(created.body).toMatchObject({ status: "COMPROVADO", comprovante: { arquivoDisponivel: true } });
    const { id } = created.body;
    const path = `/api/v1/deliveries/${id}`;
    const list = () => request(f.app).get("/api/v1/deliveries").auth(f.tokens.driver, { type: "bearer" }).query({ limit: 1 });
    const page = await list();
    expect(page.body.itens).toMatchObject([{ id, driverId: f.driverId, identificacaoDocumento: "NF 87 / Rota B" }]);
    expect((await list().query({ cursor: page.body.proximoCursor })).body.itens).toMatchObject([{ id: key }]);
    expect((await request(f.app).get(path).auth(f.tokens.otherDriver, { type: "bearer" })).status).toBe(403);
    expect((await request(f.app).get(path).auth(f.tokens.otherTenant, { type: "bearer" })).status).toBe(404);
    const approval = await request(f.app).patch(`${path}/check`).auth(f.tokens.operator, { type: "bearer" }).send({ aprovado: true });
    expect(approval.body.status).toBe("CONFERIDO");
    expect((await send()).body.id).toBe(id);
    expect((await attach(standalone().field("identificacaoDocumento", "Outro documento"))).status).toBe(409);
    const detail = await request(f.app).get(path).auth(f.tokens.driver, { type: "bearer" });
    expect(detail.body).toMatchObject({ id, destinatario: "Cliente sintético", status: "CONFERIDO" });
    const sha256 = createHash("sha256").update(jpeg).digest("hex");
    expect(detail.body.comprovante).toMatchObject({ sha256, tipoArquivo: "image/jpeg" });
    const events = await f.db.collection(`tenants/${f.tenant}/deliveries/${id}/eventosComprovante`).get();
    expect(events.docs.map(doc => doc.data())).toEqual(expect.arrayContaining([
      expect.objectContaining({ acao: "CAPTURADO", sha256, registradoEm: expect.any(Timestamp) }),
      expect.objectContaining({ acao: "APROVADO", sha256, registradoEm: expect.any(Timestamp) }),
    ]));
    expect(events.size).toBe(2);
    expect(JSON.stringify(detail.body)).not.toContain("arquivoPath");
    expect((await f.storage.bucket().getFiles({ prefix: `tenants/${f.tenant}/deliveries/${id}/` }))[0]).toHaveLength(1);
  }, 30_000);

  it("simula e conclui a solicitação sintética com revogação e limpeza do perfil", async () => {
    const uid = `deletavel-${crypto.randomUUID()}`;
    const email = `${uid}@example.test`;
    const accountId = createHash("sha256").update(uid).digest("hex");
    const profile = f.db.doc(`cadastrosPublicos/cadastro-${accountId}`);
    const deletion = f.db.doc(`solicitacoesExclusaoConta/${accountId}`);
    const cli = async (protocol: string, apply = false) => {
      const args = ["scripts/process-account-deletion.mjs", "--projeto=demo-entregaprova", `--protocolo=${protocol}`];
      if (apply) args.push("--apply");
      const { stdout } = await promisify(execFile)(process.execPath, args, {
        env: { ...process.env, FIREBASE_PROJECT_ID: "demo-entregaprova", ACCOUNT_DELETION_APPROVAL_REFERENCE: "fixture.test" },
      });
      return JSON.parse(stdout);
    };
    try {
      await f.auth.createUser({ uid, email, password: "Teste@123" });
      await profile.create({ uid, tipo: "cpf" });
      const login = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=emulator-key`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: "Teste@123", returnSecureToken: true }),
      });
      const { idToken } = await login.json() as { idToken: string };
      const account = "/api/v1/conta/exclusao";
      const requested = await request(f.app).post(account).auth(idToken, { type: "bearer" }).send({ confirmar: true });
      expect(requested.status).toBe(202);
      expect(await cli(requested.body.protocolo)).toMatchObject({ status: "RECEBIDA", modo: "simular" });
      expect((await profile.get()).exists).toBe(true);
      expect(await cli(requested.body.protocolo, true)).toMatchObject({ status: "CONCLUIDA" });
      expect(await cli(requested.body.protocolo, true)).toMatchObject({ status: "CONCLUIDA" });
      expect((await profile.get()).exists).toBe(false);
      expect((await deletion.get()).data()).not.toHaveProperty("uid");
      expect((await request(f.app).get(account).auth(idToken, { type: "bearer" })).status).toBe(401);
    } finally {
      await Promise.all([profile.delete(), deletion.delete(), f.auth.deleteUsers([uid])]);
    }
  }, 30_000);

  it("cria pela chave e completa os dados fiscais pelo XML uma única vez, preservando a conferência", async () => {
    const original = await attach(standalone().field("chaveNFe", key));
    expect(original.body.id).toBe(key);
    const path = `/api/v1/deliveries/${key}`;
    const check = await request(f.app).patch(`${path}/check`).auth(f.tokens.operator, { type: "bearer" }).send({ aprovado: true });
    expect(check.body.status).toBe("CONFERIDO");
    const imported = await importNote();
    expect(imported.status).toBe(201);
    expect(imported.body).toMatchObject({ driverId: f.driverId, numeroNF: "1", status: "CONFERIDO", emitente: "EMITENTE SINTETICO" });
    const detail = await request(f.app).get(path).auth(f.tokens.driver, { type: "bearer" });
    expect(detail.body).toMatchObject({ status: "CONFERIDO", conferencia: { aprovado: true },
      comprovante: { recebedorNome: "Recebedor Sintético", arquivoDisponivel: true } });
    expect((await importNote()).status).toBe(409);
    expect((await attach(standalone(f.tokens.driver, "new-attempt").field("chaveNFe", key))).status).toBe(409);
  }, 30_000);

  it("respeita a atribuição existente, autoriza reenvio e bloqueia entradas inválidas", async () => {
    const path = `/api/v1/deliveries/${key}`;
    const importUnassigned = await request(f.app).post("/api/v1/entregas/xml").auth(f.tokens.operator, { type: "bearer" })
      .send({ xmlContent: xml() });
    expect(importUnassigned.status).toBe(201);
    expect((await attach(standalone().field("chaveNFe", key))).status).toBe(403);
    await f.db.doc(`tenants/${f.tenant}/deliveries/${key}`).update({ driverId: f.driverId });
    expect((await attach(standalone(f.tokens.otherDriver).field("chaveNFe", key))).status).toBe(403);
    expect((await attach(standalone(f.tokens.operator).field("chaveNFe", key))).status).toBe(403);
    expect((await attach(standalone().field("tenantId", f.otherTenant).field("chaveNFe", key))).status).toBe(400);
    expect((await attach(standalone().field("chaveNFe", "1".repeat(44)))).status).toBe(422);
    expect((await attach(standalone().field("chaveNFe", key), Buffer.from("imagem falsa"))).status).toBe(415);
    expect((await attach(standalone().field("chaveNFe", key), Buffer.alloc(300_001))).status).toBe(413);
    expect((await attach(standalone().field("chaveNFe", key))).status).toBe(200);
    expect((await attach(standalone(f.tokens.driver, "duplicate").field("chaveNFe", key))).status).toBe(409);
    expect((await request(f.app).patch(`${path}/check`).auth(f.tokens.operator, { type: "bearer" })
      .send({ aprovado: false, motivo: "Foto ilegível" })).status).toBe(200);
    expect((await attach(standalone(f.tokens.driver, "replacement").field("chaveNFe", key))).status).toBe(200);
  }, 30_000);

  it("confirma só uma entrega em envios concorrentes com a mesma chave de idempotência", async () => {
    const send = () => attach(standalone().field("identificacaoDocumento", "Canhoto concorrente"));
    const results = await Promise.all([send(), send()]);
    const success = results.find(response => response.status === 200);
    expect(success).toBeDefined();
    for (const response of results) {
      if (response.status === 200) expect(response.body.id).toBe(success!.body.id);
      else expect(response.body.code).toBe("UPLOAD_EM_ANDAMENTO");
    }
    expect((await send()).body.id).toBe(success!.body.id);
    expect((await f.db.collection(`tenants/${f.tenant}/deliveries`).get()).size).toBe(1);
    expect((await f.storage.bucket().getFiles({ prefix: `tenants/${f.tenant}/deliveries/` }))[0]).toHaveLength(1);
  }, 30_000);

  it("consulta o motorista da empresa no Auth Emulator e importa o XML com o UID retornado", async () => {
    const account = await f.auth.updateUser(f.driverId, { displayName: "Érica Motorista" });
    const lookup = await request(f.app).get("/api/v1/usuarios/motoristas").auth(f.tokens.operator, { type: "bearer" })
      .query({ q: "ÉRICA" });
    expect(lookup.status).toBe(200);
    expect(lookup.body).toEqual({ itens: [{ uid: f.driverId, nome: "Érica Motorista", email: account.email }] });

    const forbidden = await request(f.app).get("/api/v1/usuarios/motoristas").auth(f.tokens.otherTenant, { type: "bearer" })
      .query({ q: "Érica" });
    expect(forbidden.body).toEqual({ itens: [] });

    const imported = await request(f.app).post("/api/v1/deliveries/xml").auth(f.tokens.operator, { type: "bearer" })
      .send({ xmlContent: xml(), driverId: lookup.body.itens[0].uid });
    expect(imported.status).toBe(201);
    expect(imported.body).toMatchObject({ driverId: f.driverId, status: "PENDENTE" });
  });

  it("vincula a conta Firebase verificada somente após aceitar o convite", async () => {
    const email = `novo-${f.tenant}@example.test`;
    const post = () => request(f.app).post("/api/v1/usuarios").auth(f.tokens.admin, { type: "bearer" });
    const created = await post().send({ email, role: "driver" });
    expect(created.status).toBe(201);
    const codigo: string = created.body.codigo;
    expect(created.body.uid).toBeUndefined();
    await expect(f.auth.getUserByEmail(email)).rejects.toMatchObject({ code: "auth/user-not-found" });
    const { uid } = await f.auth.createUser({ email, password: "Teste@123", emailVerified: true });
    try {
      expect((await f.auth.getUser(uid)).customClaims).toBeUndefined();
      const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=emulator-key`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: "Teste@123", returnSecureToken: true }),
      });
      expect(response.status).toBe(200);
      const { idToken } = await response.json() as { idToken: string };
      const accept = () => request(f.app).post("/api/v1/convites/aceitar").auth(idToken, { type: "bearer" }).send({ codigo });
      expect((await accept()).status).toBe(204);
      expect((await f.auth.getUser(uid)).customClaims).toEqual({ tenantId: f.tenant, role: "driver" });
      expect((await accept()).status).toBe(204);
      const member = await post().send({ email, role: "driver" });
      expect(member.status).toBe(200);
      expect(member.body).toEqual({ uid, role: "driver" });
      expect((await post().send({ email, role: "operator" })).status).toBe(409);
      expect((await f.auth.getUser(uid)).customClaims).toEqual({ tenantId: f.tenant, role: "driver" });
    } finally {
      const hash = (value: string) => createHash("sha256").update(value).digest("hex");
      await f.db.doc(`convitesUsuarios/${hash(codigo)}`).delete();
      await f.db.doc(`cadastrosPublicos/cadastro-${hash(uid)}`).delete();
      await f.auth.deleteUser(uid);
    }
  });

  it("conta registros legados sem imprimir seus dados ou gravar no Firestore", async () => {
    const executar = () => promisify(execFile)(process.execPath, ["scripts/audit-registration-documents.mjs", "demo-entregaprova"]);
    const contagem = (stdout: string) => JSON.parse(stdout).cadastrosComCampoDocumento as number;
    const anterior = contagem((await executar()).stdout);
    const ref = f.db.doc(`cadastrosPublicos/${f.tenant}`);
    const outroRef = f.db.doc(`cadastrosPublicos/${f.otherTenant}`);
    const legado = { documento: "DOCUMENTO LEGADO SINTÉTICO", tipo: "cpf" };
    try {
      await Promise.all([ref.create(legado), outroRef.create({ tipo: "cpf", documentoHash: "hash-sintetico" })]);
      const { stdout } = await executar();
      expect(JSON.parse(stdout)).toEqual({ cadastrosComCampoDocumento: anterior + 1 });
      expect((await ref.get()).data()).toEqual(legado);
    } finally {
      await Promise.all([ref.delete(), outroRef.delete()]);
    }
  }, 15_000);

  it.each(["chaves", "período"])("US-05: baixa pacote com manifesto por %s usando os três emuladores", async (modo) => {
    expect((await importNote()).status).toBe(201);
    expect((await proof()).status).toBe(200);
    expect((await request(f.app).post(`/api/v1/entregas/${key}/conferencia`)
      .auth(f.tokens.operator, { type: "bearer" }).send({ decisao: "APROVAR" })).status).toBe(200);
    const embarcadorId = key.slice(6, 20);
    const inicio = "2026-11-01T00:00:00.000Z";
    const fim = "2026-11-30T23:59:59.999Z";
    if (modo === "período") {
      const deliveries = f.db.collection(`tenants/${f.tenant}/deliveries`);
      const batch = f.db.batch();
      batch.update(deliveries.doc(key), { criadoEm: inicio });
      batch.set(deliveries.doc("0" + key.slice(1)), { status: "PENDENTE", criadoEm: fim });
      batch.set(deliveries.doc("1" + key.slice(1)), { status: "CONFERIDO", criadoEm: "2026-12-01T00:00:00.000Z" });
      batch.set(deliveries.doc(key.slice(0, 6) + "9".repeat(14) + key.slice(20)), { status: "CONFERIDO", criadoEm: fim });
      batch.set(f.db.doc(`tenants/${f.otherTenant}/deliveries/${"2" + key.slice(1)}`), { status: "CONFERIDO", criadoEm: fim });
      await batch.commit();
    }
    const selecao = modo === "período" ? { inicio, fim } : { entregaIds: [key] };
    const created = await request(f.app).post("/api/v1/pacotes-comprovacao")
      .auth(f.tokens.financeiro, { type: "bearer" }).send({ embarcadorId, ...selecao });
    expect(created.status).toBe(202);
    const url = created.headers.location;
    let job;
    for (let attempt = 0; attempt < 100; attempt++) {
      job = await request(f.app).get(url).auth(f.tokens.financeiro, { type: "bearer" });
      if (job.body.status !== "PROCESSANDO") break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    expect(job?.body.status).toBe("PRONTO");
    expect((await request(f.app).get(url).auth(f.tokens.otherTenant, { type: "bearer" })).status).toBe(404);
    expect((await request(f.app).get(url).auth(f.tokens.driver, { type: "bearer" })).status).toBe(403);
    const download = await request(f.app).get(job!.body.urlDownload).buffer(true).parse((res, callback) => {
      const chunks: Buffer[] = [];
      res.on("data", chunk => chunks.push(Buffer.from(chunk)));
      res.on("end", () => callback(null, Buffer.concat(chunks)));
    });
    expect(download.status).toBe(200);
    const files = unzipSync(download.body);
    expect(Buffer.from(files[`fotos/${key}.jpg`])).toEqual(jpeg);
    const manifest = JSON.parse(strFromU8(files["manifesto.json"]));
    expect(manifest.arquivos).toHaveLength(2);
    expect(manifest.arquivos[1].sha256).toBe(createHash("sha256").update(jpeg).digest("hex"));
  }, 30_000);

  it("verifica ID token do Auth e persiste importação/emitente no Firestore", async () => {
    expect((await importNote()).status).toBe(201);
    const snap = await f.db.doc(`tenants/${f.tenant}/deliveries/${key}`).get();
    expect(snap.data()).toMatchObject({ emitente: "EMITENTE SINTETICO", driverId: f.driverId, status: "PENDENTE" });
    expect((await importNote()).status).toBe(409);
    expect((await request(f.app).get("/api/v1/entregas").auth("invalid-token", { type: "bearer" })).status).toBe(401);
    const parts = f.tokens.driver.split(".");
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString());
    payload.iat = Math.floor(Date.now() / 1000) - 7200;
    payload.exp = payload.iat + 3600;
    parts[1] = Buffer.from(JSON.stringify(payload)).toString("base64url");
    expect((await request(f.app).get("/api/v1/entregas").auth(parts.join("."), { type: "bearer" })).status).toBe(401);
  });

  it("CT-15: lista somente o tenant e o motorista verificados", async () => {
    expect((await importNote()).status).toBe(201);
    for (const role of ["operator", "driver"]) {
      const res = await request(f.app).get("/api/v1/entregas").auth(f.tokens[role], { type: "bearer" });
      expect(res.status).toBe(200);
      expect(res.body.itens.map((item: { id: string }) => item.id)).toEqual([key]);
    }
    for (const role of ["otherDriver", "otherTenant"]) {
      const res = await request(f.app).get("/api/v1/entregas").auth(f.tokens[role], { type: "bearer" });
      expect(res.body.itens).toEqual([]);
    }
    expect((await request(f.app).get(`/api/v1/entregas/${key}`).auth(f.tokens.otherDriver, { type: "bearer" })).status).toBe(403);
    expect((await request(f.app).get(`/api/v1/entregas/${key}`).auth(f.tokens.otherTenant, { type: "bearer" })).status).toBe(404);
    expect((await request(f.app).post(`/api/v1/entregas/${key}/comprovantes`).auth(f.tokens.otherDriver, { type: "bearer" })).status).toBe(403);
    expect((await request(f.app).post(`/api/v1/entregas/${key}/conferencia`).auth(f.tokens.otherTenant, { type: "bearer" }).send({ decisao: "APROVAR" })).status).toBe(404);
    expect((await request(f.app).get("/api/v1/entregas?driverId=outro").auth(f.tokens.driver, { type: "bearer" })).status).toBe(400);
  });

  it("CT-14: operador pagina com cursor e combina filtros no Firestore", async () => {
    const ids = [1, 2, 3, 4].map(n => String(n).padStart(44, "0"));
    const collection = f.db.collection(`tenants/${f.tenant}/deliveries`);
    const dezembro = "2026-12-05T00:00:00.000Z";
    await Promise.all([
      collection.doc(ids[0]).set({ driverId: f.driverId, status: "COMPROVADO", criadoEm: dezembro }),
      collection.doc(ids[1]).set({ driverId: f.driverId, status: "COMPROVADO", criadoEm: dezembro }),
      collection.doc(ids[2]).set({ driverId: f.driverId, status: "COMPROVADO", criadoEm: "2026-11-20T00:00:00.000Z" }),
      collection.doc(ids[3]).set({ status: "REJEITADO", criadoEm: dezembro }),
    ]);
    const get = (query: string) => request(f.app).get(`/api/v1/entregas?status=COMPROVADO&limit=2${query}`).auth(f.tokens.operator, { type: "bearer" });
    const first = await get("");
    expect(first.status).toBe(200);
    expect(first.body.itens.map((item: { id: string }) => item.id)).toEqual([ids[1], ids[0]]);
    const second = await get(`&cursor=${first.body.proximoCursor}`);
    expect(second.status).toBe(200);
    expect(second.body.itens.map((item: { id: string }) => item.id)).toEqual([ids[2]]);
    expect(second.body.proximoCursor).toBeNull();
    expect((await get(`&cursor=${ids[0]}`)).body).toEqual(second.body);
    expect((await get("&cursor=v1.invalido")).body.code).toBe("CURSOR_INVALIDO");
    const driverList = (cursor?: string) => request(f.app).get("/api/v1/entregas")
      .query({ status: "COMPROVADO", ...(cursor ? { cursor } : {}) }).auth(f.tokens.driver, { type: "bearer" });
    expect((await driverList()).body.itens.map((item: { id: string }) => item.id)).toEqual([ids[1], ids[0], ids[2]]);
    expect((await driverList(ids[3])).status).toBe(400);
    expect((await request(f.app).get("/api/v1/entregas?limit=0").auth(f.tokens.driver, { type: "bearer" })).status).toBe(400);
  });

  it("resume todas as entregas visíveis sem contar outras empresas ou motoristas", async () => {
    const batch = f.db.batch();
    for (let index = 0; index < 24; index++) {
      const id = String(index).padStart(44, "0");
      const status = index < 21 ? "PENDENTE" : ["REJEITADO", "COMPROVADO", "CONFERIDO"][index - 21];
      batch.set(f.db.doc(`tenants/${f.tenant}/deliveries/${id}`), {
        status, driverId: index < 22 ? f.driverId : null, criadoEm: "2026-12-05T00:00:00.000Z",
      });
    }
    batch.set(f.db.doc(`tenants/${f.otherTenant}/deliveries/${key}`), { status: "PENDENTE", driverId: f.driverId });
    await batch.commit();
    const get = (role: string) => request(f.app).get("/api/v1/entregas/resumo").auth(f.tokens[role], { type: "bearer" });
    const expected = { PENDENTE: 21, REJEITADO: 1, COMPROVADO: 1, CONFERIDO: 1 };
    expect((await get("operator")).body).toEqual({ total: 24, porStatus: expected });
    expect((await get("driver")).body).toEqual({ total: 22, porStatus: { ...expected, COMPROVADO: 0, CONFERIDO: 0 } });
    expect((await get("otherTenant")).body.total).toBe(1);
    expect((await get("otherDriver")).body.total).toBe(0);
  });

  it("simula e aplica a normalização de datas legadas de forma idempotente", async () => {
    const project = "demo-entregaprova-dates";
    const app = initializeApp({ projectId: project }, project);
    const collection = getFirestore(app).collection(`tenants/${f.tenant}/deliveries`);
    const [missing, timestamp, offset, invalid] = [1, 2, 3, 4].map(n => collection.doc(String(n).padStart(44, "0")));
    const audit = async (...flags: string[]) => {
      const { stdout } = await promisify(execFile)(process.execPath, ["scripts/audit-delivery-dates.mjs", project, ...flags]);
      return JSON.parse(stdout);
    };
    try {
      const date = "2026-12-05T03:00:00.000Z";
      await Promise.all([
        missing.set({ status: "PENDENTE" }),
        timestamp.set({ criadoEm: Timestamp.fromDate(new Date(date)) }),
        offset.set({ criadoEm: "2026-12-05T00:00:00-03:00" }),
      ]);
      const original = await missing.get();
      expect(await audit()).toMatchObject({ ausentes: 1, normalizaveis: 2, atualizadas: 0, invalidas: 0 });
      expect((await missing.get()).get("criadoEm")).toBeUndefined();
      expect(await audit("--apply")).toMatchObject({ atualizadas: 3 });
      expect((await missing.get()).get("criadoEm")).toBe(original.createTime?.toDate().toISOString());
      expect((await timestamp.get()).get("criadoEm")).toBe(date);
      expect((await offset.get()).get("criadoEm")).toBe(date);
      expect(await audit("--apply")).toMatchObject({ ausentes: 0, normalizaveis: 0, atualizadas: 0, invalidas: 0 });
      await invalid.set({ criadoEm: "2026-02-30T00:00:00.000Z" });
      await expect(audit("--apply")).rejects.toMatchObject({ code: 2, stdout: expect.stringContaining('"invalidas":1') });
      expect((await invalid.get()).get("criadoEm")).toBe("2026-02-30T00:00:00.000Z");
    } finally {
      await Promise.all([missing, timestamp, offset, invalid].map(doc => doc.delete()));
      await deleteApp(app);
    }
  }, 15_000);

  it("salva bytes reais e confere/rejeita/reenvia; somente a assinatura é substituída", async () => {
    expect((await importNote()).status).toBe(201);
    expect((await proof()).status).toBe(200);
    expect((await proof()).status).toBe(200);
    const [files] = await f.storage.bucket().getFiles({ prefix: `tenants/${f.tenant}/deliveries/${key}/` });
    expect(files).toHaveLength(1);
    expect((await files[0].download())[0]).toEqual(jpeg);
    const check = (body: object) => request(f.app).post(`/api/v1/entregas/${key}/conferencia`).auth(f.tokens.operator, { type: "bearer" }).send(body);
    expect((await check({ decisao: "REJEITAR" })).status).toBe(400);
    expect((await check({ decisao: "REJEITAR", motivo: "Imagem ilegível" })).body.status).toBe("REJEITADO");
    const reupload = await request(f.app).post(`/api/v1/entregas/${key}/comprovantes`).auth(f.tokens.driver, { type: "bearer" })
      .set("Idempotency-Key", "integration-proof-2").field("recebedor", "NOVO NOME SINTETICO")
      .field("dataHora", "2026-11-05T11:00:00-03:00").attach("foto", jpeg, { filename: "foto.jpg", contentType: "image/jpeg" });
    expect(reupload.status).toBe(200);
    expect((await check({ decisao: "APROVAR" })).body.status).toBe("CONFERIDO");
    const detail = await request(f.app).get(`/api/v1/entregas/${key}`).auth(f.tokens.operator, { type: "bearer" });
    expect(detail.body.status).toBe("CONFERIDO");
    expect(detail.body.comprovante.arquivoDisponivel).toBe(true);
    expect(JSON.stringify(detail.body)).not.toContain("arquivoPath");
  }, 30_000);

  it("mantém o detalhe e permite rejeitar após a remoção do arquivo no Storage Emulator", async () => {
    expect((await importNote()).status).toBe(201);
    expect((await proof()).status).toBe(200);
    const [files] = await f.storage.bucket().getFiles({ prefix: `tenants/${f.tenant}/deliveries/${key}/` });
    expect(files).toHaveLength(1);
    await files[0].delete();

    const detail = await request(f.app).get(`/api/v1/entregas/${key}`).auth(f.tokens.operator, { type: "bearer" });
    expect(detail.status).toBe(200);
    expect(detail.body).toMatchObject({ numeroNF: "1", status: "COMPROVADO", comprovante: {
      statusArquivo: "ARQUIVO_AUSENTE", arquivoDisponivel: false, arquivoUrl: null,
    } });
    expect((await request(f.app).post(`/api/v1/entregas/${key}/conferencia`).auth(f.tokens.operator, { type: "bearer" })
      .send({ decisao: "REJEITAR", motivo: "Solicito reenvio do comprovante" })).body.status).toBe("REJEITADO");
  }, 30_000);

  it("confirma o reenvio da mesma chave depois de perder a resposta e a entrega ser conferida", async () => {
    expect((await importNote()).status).toBe(201);
    f.signer.mockRejectedValueOnce(new Error("Assinatura indisponível no primeiro envio"));
    expect((await proof()).status).toBe(200); // O cliente pode perder esta resposta mesmo com a gravação concluída.
    const check = await request(f.app).post(`/api/v1/entregas/${key}/conferencia`).auth(f.tokens.operator, { type: "bearer" })
      .send({ decisao: "APROVAR" });
    expect(check.body.status).toBe("CONFERIDO");

    f.signer.mockRejectedValueOnce(new Error("Assinatura indisponível na confirmação"));
    const replay = await proof();
    expect(replay.status).toBe(200);
    expect(replay.body).toMatchObject({ id: key, status: "COMPROVADO", comprovante: {
      statusArquivo: "STORAGE_INDISPONIVEL", arquivoDisponivel: false, arquivoUrl: null,
    } });
    const saved = await f.db.doc(`tenants/${f.tenant}/deliveries/${key}`).get();
    expect(saved.get("status")).toBe("CONFERIDO");
    const [files] = await f.storage.bucket().getFiles({ prefix: `tenants/${f.tenant}/deliveries/${key}/` });
    expect(files).toHaveLength(1);
  }, 30_000);

  it("US-04: agrupa limites de aging, valores e status, com filtros e isolamento", async () => {
    const get = (token = f.tokens.financeiro) => request(f.app).get("/api/v1/pendencias").auth(token, { type: "bearer" });
    const vazio = await get();
    expect(vazio.status).toBe(200);
    expect(vazio.body).toMatchObject({ total: 0, itens: [], resumoPorEmbarcador: [] });
    expect(vazio.body.totais.faixas.map((faixa: { quantidade: number }) => faixa.quantidade)).toEqual([0, 0, 0, 0]);

    const diasAtras = (dias: number) => new Date(Date.now() - (dias * 24 + 1) * 3_600_000);
    const embarcadorId = key.slice(6, 20);
    const outroEmbarcador = "9".repeat(14);
    const salvar = (tenant: string, indice: number, dias: number, status: string, cnpj = embarcadorId) => {
      const id = key.slice(0, 6) + cnpj + String(indice).padStart(24, "0");
      return f.db.doc(`tenants/${tenant}/deliveries/${id}`).set({
        status, emitente: "EMITENTE SINTETICO", valorTotal: 0.15,
        criadoEm: diasAtras(0).toISOString(),
        ...(indice === 0 ? {} : { pendenteDesde: Timestamp.fromDate(diasAtras(dias)) }),
      });
    };
    await Promise.all([
      ...[0, 3, 4, 7, 8, 15, 16].map((dias, indice) => salvar(f.tenant, indice, dias, ["PENDENTE", "COMPROVADO", "REJEITADO"][indice % 3])),
      salvar(f.tenant, 7, 31, "CONFERIDO"),
      salvar(f.tenant, 8, 16, "PENDENTE", outroEmbarcador),
      salvar(f.otherTenant, 9, 35, "PENDENTE"),
    ]);

    const painel = await get(f.tokens.admin).query({ tamanhoPagina: 1, pagina: 2 });
    expect(painel.status).toBe(200);
    expect(painel.body).toMatchObject({
      total: 8, pagina: 2, tamanhoPagina: 1, itens: [{ agingDias: 3 }],
      totais: { totalPendentes: 8, valorRetido: 1.2, agingMaximoDias: 16 },
    });
    expect(painel.body.resumoPorEmbarcador).toHaveLength(2);
    expect(painel.body.resumoPorEmbarcador[0]).toMatchObject({
      embarcador: { id: embarcadorId }, totalPendentes: 7, valorRetido: 1.05,
      faixas: [{ quantidade: 2 }, { quantidade: 2 }, { quantidade: 2 }, { quantidade: 1 }],
    });
    const filtrado = await get().query({ embarcadorId, faixaAging: "DE_4_A_7_DIAS", status: "REJEITADO" });
    expect(filtrado.body).toMatchObject({ total: 1, itens: [{ agingDias: 4, status: "REJEITADO" }] });
    expect((await get().query({ tenantId: f.otherTenant })).status).toBe(400);
    expect((await get().query({ status: "CONFERIDO" })).status).toBe(400);
    expect((await get().query({ pagina: 0 })).status).toBe(400);
    expect((await get(f.tokens.operator)).status).toBe(403);
  });

  it("US-04: consolida 1.000 entregas independentemente do tamanho da página", async () => {
    const total = 1_000;
    const collection = f.db.collection(`tenants/${f.tenant}/deliveries`);
    for (let inicio = 0; inicio < total; inicio += 250) {
      const batch = f.db.batch();
      for (let indice = inicio; indice < inicio + 250; indice++) {
        batch.set(collection.doc(key.slice(0, 20) + String(indice).padStart(24, "0")), {
          status: "PENDENTE", emitente: "EMITENTE SINTETICO", valorTotal: 10.11, criadoEm: "2026-01-01T00:00:00.000Z",
        });
      }
      await batch.commit();
    }
    const inicio = performance.now();
    const resposta = await request(f.app).get("/api/v1/pendencias").auth(f.tokens.financeiro, { type: "bearer" });
    const duracao = performance.now() - inicio;
    expect(resposta.status).toBe(200);
    expect(resposta.body.itens).toHaveLength(20);
    expect(resposta.body.totais).toMatchObject({ totalPendentes: total, valorRetido: 10_110 });
    if (process.env.VERIFY_AGING_LATENCY === "1") {
      console.info(`Aging de 1.000 entregas (emulador, HTTP): ${duracao.toFixed(2)} ms`);
      expect(duracao).toBeLessThan(2_000);
    }
  }, 30_000);
});
