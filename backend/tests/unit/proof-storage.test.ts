import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { createSupabaseProofStorage, ProofObjectMissingError } from "../../src/services/proof-storage.js";
import { jpeg } from "../helpers.js";
import { createRuntimeProofStorage } from "../../src/config/proof-storage.js";

function fixture() {
  const transport = vi.fn<typeof fetch>();
  const client = createClient("https://synthetic.supabase.co", "backend-synthetic-secret", {
    auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: transport },
  });
  return { transport, storage: createSupabaseProofStorage(client, "comprovantes") };
}
const failure = (code: string, status: number) => Response.json({ code, message: "synthetic", statusCode: String(status) }, { status });
const path = "tenants/tenant-a/deliveries/123/proofs/hash";
const validBucket = {
  public: false,
  file_size_limit: 300_000,
  allowed_mime_types: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
};

function configureSupabaseRuntime() {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("PROOF_STORAGE_PROVIDER", "supabase");
  vi.stubEnv("SUPABASE_URL", "https://synthetic.supabase.co");
  vi.stubEnv("SUPABASE_SECRET_KEY", "backend-synthetic-secret");
  vi.stubEnv("SUPABASE_STORAGE_BUCKET", "comprovantes");
}

describe("Adaptador Supabase com SDK real e transporte HTTP simulado", () => {
  it("baixa os bytes privados e propaga indisponibilidade", async () => {
    const { transport, storage } = fixture();
    transport.mockResolvedValueOnce(new Response(new Uint8Array(jpeg), { headers: { "Content-Type": "image/jpeg" } }));
    expect(await storage.download(path)).toEqual(jpeg);
    expect(String(transport.mock.calls[0][0])).toContain("/storage/v1/object/comprovantes/");
    expect(new Headers(transport.mock.calls[0][1]?.headers).get("authorization")).toBe("Bearer backend-synthetic-secret");
    transport.mockResolvedValueOnce(failure("NoSuchKey", 404));
    await expect(storage.download(path)).rejects.toThrow();
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  it("envia bytes sem sobrescrever, reutiliza só duplicatas e propaga falhas", async () => {
    const { transport, storage } = fixture();
    transport.mockResolvedValueOnce(Response.json({ Key: path, Id: "synthetic-id" }));
    await storage.uploadIfAbsent(path, jpeg, "image/jpeg");
    const [url, init] = transport.mock.calls[0];
    expect(String(url)).toContain(`/storage/v1/object/comprovantes/${path}`);
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("x-upsert")).toBe("false");
    expect(new Headers(init?.headers).get("content-type")).toBe("image/jpeg");
    expect(init?.body).toEqual(jpeg);
    transport.mockResolvedValueOnce(failure("ResourceAlreadyExists", 409));
    await expect(storage.uploadIfAbsent(path, jpeg, "image/jpeg")).resolves.toBeUndefined();
    transport.mockResolvedValueOnce(failure("AccessDenied", 403));
    await expect(storage.uploadIfAbsent(path, jpeg, "image/jpeg")).rejects.toMatchObject({ status: 403 });
  });

  it("distingue foto removida de bucket inexistente e credencial inválida", async () => {
    const { transport, storage } = fixture();
    transport.mockResolvedValueOnce(Response.json({ id: "synthetic-id" }));
    expect(await storage.exists(path)).toBe(true);
    transport.mockResolvedValueOnce(failure("NoSuchKey", 404));
    expect(await storage.exists(path)).toBe(false);
    for (const [code, status] of [["NoSuchBucket", 404], ["InvalidJWT", 401], ["InternalError", 500]] as const) {
      transport.mockResolvedValueOnce(failure(code, status));
      await expect(storage.exists(path)).rejects.toMatchObject({ code });
    }
    transport.mockRejectedValueOnce(new Error("offline"));
    await expect(storage.exists(path)).rejects.toThrow();
  });

  it.each([400, 409])("reconhece duplicata legada com HTTP %i", async (status) => {
    const { transport, storage } = fixture();
    transport.mockResolvedValueOnce(Response.json({ error: "Duplicate", statusCode: "409" }, { status }));
    await expect(storage.uploadIfAbsent(path, jpeg, "image/jpeg")).resolves.toBeUndefined();
  });

  it("confirma o bucket antes de interpretar um 404 legado como ausência do objeto", async () => {
    const { transport, storage } = fixture();
    transport.mockResolvedValueOnce(Response.json({ statusCode: "404" }, { status: 400 }))
      .mockResolvedValueOnce(Response.json({ id: "comprovantes" }));
    await expect(storage.exists(path)).resolves.toBe(false);

    transport.mockResolvedValueOnce(Response.json({ statusCode: "404" }, { status: 404 }))
      .mockResolvedValueOnce(failure("NoSuchBucket", 404));
    await expect(storage.exists(path)).rejects.toMatchObject({ code: "NoSuchBucket" });
  });

  it("gera URL temporária por até 15 minutos e propaga erro de assinatura", async () => {
    const { transport, storage } = fixture();
    transport.mockResolvedValueOnce(Response.json({ signedURL: "/object/sign/comprovantes/synthetic?token=fake" }));
    expect(await storage.signedUrl(path, Date.now() + 900_000)).toContain("/storage/v1/object/sign/");
    const sent = JSON.parse(String(transport.mock.calls[0][1]?.body));
    expect(sent.expiresIn).toBeGreaterThanOrEqual(899);
    expect(sent.expiresIn).toBeLessThanOrEqual(900);
    transport.mockResolvedValueOnce(failure("AccessDenied", 403));
    await expect(storage.signedUrl(path, Date.now() + 900_000)).rejects.toMatchObject({ status: 403 });
    transport.mockResolvedValueOnce(failure("NoSuchKey", 404));
    await expect(storage.signedUrl(path, Date.now() + 900_000)).rejects.toBeInstanceOf(ProofObjectMissingError);
  });

  it("produção recusa bucket público ou sem restrições antes de iniciar o servidor", async () => {
    configureSupabaseRuntime();
    for (const body of [{ ...validBucket, public: true }, { ...validBucket, file_size_limit: null }, { ...validBucket, allowed_mime_types: ["*/*"] }]) {
      vi.stubGlobal("fetch", vi.fn(async () => Response.json(body)));
      await expect(createRuntimeProofStorage()).rejects.toThrow("Bucket Supabase");
    }
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(validBucket)));
    await expect(createRuntimeProofStorage()).resolves.toHaveProperty("uploadIfAbsent");
  });

  it("propaga o timeout ao consultar se o comprovante existe", async () => {
    configureSupabaseRuntime();
    const expired = AbortSignal.abort(new DOMException("Tempo limite excedido", "TimeoutError"));
    const timeout = vi.spyOn(AbortSignal, "timeout")
      .mockReturnValueOnce(new AbortController().signal)
      .mockReturnValueOnce(expired);
    const transport = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(validBucket))
      .mockImplementationOnce(async (_url, init) => {
        init?.signal?.throwIfAborted();
        return Response.json({ id: "synthetic-id" });
      });
    vi.stubGlobal("fetch", transport);

    const storage = await createRuntimeProofStorage();
    await expect(storage.exists(path)).rejects.toThrow();
    expect(timeout).toHaveBeenNthCalledWith(2, 15_000);
    expect(transport.mock.calls[1][1]?.signal).toBe(expired);
  });
});
