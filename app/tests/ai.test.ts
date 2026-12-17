/* eslint-disable @typescript-eslint/no-explicit-any -- mocks */
import { beforeAll, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { decrypt, encrypt } from "@/lib/server/crypto";
import { chat, listModels, testKey } from "@/lib/server/openrouter";
import { apiKeySchema, modelConfigSchema } from "@/lib/validation/ai";

beforeAll(() => { process.env.APP_ENCRYPTION_KEY = randomBytes(32).toString("base64"); });

describe("crypto", () => {
  it("round-trips and never contains the plaintext", () => {
    const s = encrypt("sk-or-secretsecretsecret", "u1:openrouter");
    expect(s).not.toContain("secretsecret");
    expect(decrypt(s, "u1:openrouter")).toBe("sk-or-secretsecretsecret");
  });
  it("fails for another owner (AAD) or tampered data", () => {
    const s = encrypt("sk-or-x", "u1:openrouter");
    expect(() => decrypt(s, "u2:openrouter")).toThrow();
    const parts = s.split("."); parts[3] = Buffer.from("tampered").toString("base64");
    expect(() => decrypt(parts.join("."), "u1:openrouter")).toThrow();
  });
  it("rejects a missing or short key", () => {
    const old = process.env.APP_ENCRYPTION_KEY; process.env.APP_ENCRYPTION_KEY = "abc";
    expect(() => encrypt("x", "a")).toThrow(/32 bytes/);
    process.env.APP_ENCRYPTION_KEY = old;
  });
});

describe("validation", () => {
  it("api key shape", () => {
    expect(apiKeySchema.safeParse({ api_key: " sk-or-v1-abcdefghijklmnop1234 " }).success).toBe(true);
    for (const k of ["", "sk-abc", "sk-or-short", "sk-or-v1-abcdefghijklmnop 1234", "x".repeat(300)]) expect(apiKeySchema.safeParse({ api_key: k }).success, k).toBe(false);
  });
  it("model config defaults and bounds", () => {
    const r = modelConfigSchema.parse({ model: "anthropic/claude-sonnet" });
    expect(r).toMatchObject({ temperature: 0.2, max_retries: 2, fallback_model: null });
    for (const bad of [{ model: "a b" }, { model: "a", temperature: 3 }, { model: "a", timeout_ms: 10 }, { model: "a", max_retries: 9 }, { model: "<script>" }])
      expect(modelConfigSchema.safeParse(bad).success).toBe(false);
  });
});

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const cfg = { model: "a/one", fallback_model: "b/two", temperature: 0.2, max_tokens: 100, timeout_ms: 5000, max_retries: 1 };
function harness(responses: Array<Response | Error>) {
  const calls: any[] = [], rows: any[] = [];
  const fetchImpl = (async (_u: string, init: any) => { calls.push(JSON.parse(init.body)); const r = responses.shift()!; if (r instanceof Error) throw r; return r; }) as any;
  const sb = { from: () => ({ insert: (r: any) => { rows.push(r); return Promise.resolve({}); } }) } as any;
  const run = () => chat({ sb, ownerId: "u", agent: "page_build", messages: [], config: cfg, key: "sk-or-KEYKEYKEYKEYKEYKEY", fetchImpl, sleep: async () => {} });
  return { calls, rows, run };
}
const okBody = { model: "a/one", choices: [{ message: { content: "hi" } }], usage: { prompt_tokens: 10, completion_tokens: 5, cost: 0.002 } };

describe("chat", () => {
  it("returns content and logs usage without prompts or key", async () => {
    const h = harness([json(200, okBody)]);
    const r = await h.run();
    expect(r).toMatchObject({ content: "hi", used_fallback: false, cost_usd: 0.002 });
    expect(h.rows).toHaveLength(1);
    expect(JSON.stringify(h.rows)).not.toContain("KEYKEY");
    expect(h.rows[0]).toMatchObject({ status: "ok", model: "a/one", prompt_tokens: 10, completion_tokens: 5 });
  });
  it("retries transient errors on the same model", async () => {
    const h = harness([json(503, {}), json(200, okBody)]);
    await h.run();
    expect(h.calls.map((c) => c.model)).toEqual(["a/one", "a/one"]);
    expect(h.rows[0].attempts).toBe(2);
  });
  it("falls back after retries are exhausted", async () => {
    const h = harness([json(429, {}), json(500, {}), json(200, { ...okBody, model: "b/two" })]);
    const r = await h.run();
    expect(h.calls.map((c) => c.model)).toEqual(["a/one", "a/one", "b/two"]);
    expect(r.used_fallback).toBe(true);
  });
  it("goes straight to the fallback on a non-retriable model error (400)", async () => {
    const h = harness([json(400, {}), json(200, okBody)]);
    await h.run();
    expect(h.calls.map((c) => c.model)).toEqual(["a/one", "b/two"]);
  });
  it("stops at once on a bad key or no credits, with a safe code", async () => {
    for (const s of [401, 402]) {
      const h = harness([json(s, { error: { message: "leak sk-or-KEYKEYKEYKEYKEYKEY" } }), json(200, okBody)]);
      await expect(h.run()).rejects.toThrow(`http_${s}`);
      expect(h.calls).toHaveLength(1);
      expect(h.rows[0]).toMatchObject({ status: "error", error_code: `http_${s}` });
    }
  });
  it("reports network errors and logs a failure row", async () => {
    const h = harness([new Error("boom"), new Error("boom"), new Error("boom"), new Error("boom")]);
    await expect(h.run()).rejects.toThrow("network");
    expect(h.rows.at(-1)).toMatchObject({ status: "error", error_code: "network" });
  });
});

describe("catalogue and key test", () => {
  it("maps capability flags and per-million pricing", async () => {
    const f = (async () => json(200, { data: [{ id: "x/y", name: "Y", context_length: 1000, pricing: { prompt: "0.000001", completion: "0.000002" }, supported_parameters: ["tools", "structured_outputs"], architecture: { input_modalities: ["text", "image"] } }, { nope: 1 }] })) as any;
    const m = await listModels(f);
    expect(m).toEqual([{ id: "x/y", name: "Y", context_length: 1000, prompt_per_mtok: 1, completion_per_mtok: 2, tools: true, structured_outputs: true, vision: true, reasoning: false }]);
  });
  it("testKey maps 401 to invalid_key and masks keys in labels", async () => {
    await expect(testKey("k", (async () => json(401, {})) as any)).rejects.toThrow("invalid_key");
    const r = await testKey("k", (async () => json(200, { data: { label: "sk-or-v1-abcdef...1234 main", usage: 1.5, limit: null } })) as any);
    expect(r.label).not.toMatch(/abcdef/);
  });
});
