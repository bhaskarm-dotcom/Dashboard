/* eslint-disable @typescript-eslint/no-explicit-any -- test helpers read untyped JSON */
// Integration tests against the real Supabase project and a running `next start` (TEST_BASE_URL).
import { config } from "dotenv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

config({ path: ".env.local" });
config({ path: ".env.test.local" });

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3100";
const REF = new globalThis.URL(URL_).hostname.split(".")[0];

const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));

type Actor = { sb: SupabaseClient; id: string; cookie: string };

async function actor(email: string, password: string): Promise<Actor> {
  const sb = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error(`sign-in failed for test user: ${error?.message}`);
  // Same cookie format @supabase/ssr reads: "base64-" + base64url(session JSON), chunked at 3180 chars.
  const value = "base64-" + Buffer.from(JSON.stringify(data.session)).toString("base64url");
  const name = `sb-${REF}-auth-token`;
  const chunks = value.match(/.{1,3180}/g)!;
  const cookie = chunks.length === 1 ? `${name}=${value}` : chunks.map((c, i) => `${name}.${i}=${c}`).join("; ");
  return { sb, id: data.user.id, cookie };
}

async function call(a: Actor | null, method: string, path: string, body?: unknown, opts: { origin?: boolean } = {}) {
  const headers: Record<string, string> = {};
  if (a) headers.cookie = a.cookie;
  if (body !== undefined) headers["content-type"] = "application/json";
  if (opts.origin !== false) headers.origin = BASE;
  const res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch {}
  return { status: res.status, json };
}

let A: Actor, B: Actor;
const cleanup: Array<() => Promise<unknown>> = [];

beforeAll(async () => {
  A = await actor(process.env.TEST_USER_A_EMAIL!, process.env.TEST_USER_A_PASSWORD!);
  B = await actor(process.env.TEST_USER_B_EMAIL!, process.env.TEST_USER_B_PASSWORD!);
});
afterAll(async () => { for (const fn of cleanup.reverse()) await fn().catch(() => {}); });

describe("RLS isolation (direct database access as each user)", () => {
  let projectId: string;
  it("A can create a project; owner defaults to A", async () => {
    const { data, error } = await A.sb.from("projects").insert({ name: "rls-a", input_type: "pdf" }).select().single();
    expect(error).toBeNull();
    expect(data!.owner_id).toBe(A.id);
    projectId = data!.id;
    cleanup.push(async () => { await A.sb.from("projects").delete().eq("id", projectId); });
  });
  it("B cannot see, update or delete A's project", async () => {
    expect((await B.sb.from("projects").select("id").eq("id", projectId)).data).toEqual([]);
    expect((await B.sb.from("projects").update({ name: "pwned" }).eq("id", projectId).select()).data).toEqual([]);
    expect((await B.sb.from("projects").delete().eq("id", projectId).select()).data).toEqual([]);
    expect((await A.sb.from("projects").select("name").eq("id", projectId).single()).data!.name).toBe("rls-a");
  });
  it("B cannot create a project owned by A", async () => {
    const { error } = await B.sb.from("projects").insert({ name: "spoof", input_type: "pdf", owner_id: A.id });
    expect(error).not.toBeNull();
  });
  it("B cannot write events or file rows into A's project", async () => {
    expect((await B.sb.from("project_events").insert({ project_id: projectId, owner_id: B.id, type: "x", message: "x" })).error).not.toBeNull();
    expect((await B.sb.from("project_files").insert({ project_id: projectId, owner_id: B.id, storage_path: `${B.id}/${projectId}/x`, file_name: "x.png", mime_type: "image/png", size_bytes: 1 })).error).not.toBeNull();
  });
  it("events are append-only for users", async () => {
    await A.sb.from("project_events").insert({ project_id: projectId, type: "t", message: "m" });
    const upd = await A.sb.from("project_events").update({ message: "edited" }).eq("project_id", projectId).select();
    const del = await A.sb.from("project_events").delete().eq("project_id", projectId).select();
    expect(upd.data ?? []).toEqual([]);
    expect(del.data ?? []).toEqual([]);
  });
  it("users cannot escalate their role", async () => {
    const { error } = await A.sb.from("profiles").update({ role: "admin" }).eq("id", A.id);
    expect(error).not.toBeNull();
    expect((await A.sb.from("profiles").select("role").eq("id", A.id).single()).data!.role).toBe("user");
  });
  it("B sees only own profile", async () => {
    const { data } = await B.sb.from("profiles").select("id");
    expect(data!.map((r) => r.id)).toEqual([B.id]);
  });
  it("storage: A can write own folder; B cannot write or read it", async () => {
    const path = `${A.id}/${projectId}/${crypto.randomUUID()}-t.png`;
    expect((await A.sb.storage.from("project-files").upload(path, PNG, { contentType: "image/png" })).error).toBeNull();
    cleanup.push(async () => { await A.sb.storage.from("project-files").remove([path]); });
    expect((await B.sb.storage.from("project-files").upload(`${A.id}/${projectId}/${crypto.randomUUID()}-evil.png`, PNG, { contentType: "image/png" })).error).not.toBeNull();
    expect((await B.sb.storage.from("project-files").download(path)).error).not.toBeNull();
  });
  it("storage bucket rejects disallowed mime types", async () => {
    const { error } = await A.sb.storage.from("project-files").upload(`${A.id}/${projectId}/${crypto.randomUUID()}-x.html`, new Blob(["<script>"], { type: "text/html" }));
    expect(error).not.toBeNull();
  });
});

describe("API routes", () => {
  let id: string;
  it("rejects anonymous requests with 401", async () => {
    expect((await call(null, "GET", "/api/projects")).status).toBe(401);
    expect((await call(null, "GET", "/api/stats")).status).toBe(401);
  });
  it("rejects mutating requests without a same-origin Origin (CSRF)", async () => {
    expect((await call(A, "POST", "/api/projects", { name: "x", input_type: "pdf" }, { origin: false })).status).toBe(403);
  });
  it("validates input", async () => {
    expect((await call(A, "POST", "/api/projects", { name: "", input_type: "pdf" })).status).toBe(422);
    expect((await call(A, "POST", "/api/projects", { name: "x", input_type: "figma_url", figma_url: "http://169.254.169.254/" })).status).toBe(422);
    expect((await call(A, "POST", "/api/projects", { name: "x", input_type: "figma_url" })).status).toBe(422);
    expect((await call(A, "GET", "/api/projects/not-a-uuid")).status).toBe(404);
  });
  it("creates a project and logs an event", async () => {
    const r = await call(A, "POST", "/api/projects", { name: "api-a", description: "d", input_type: "figma_url", figma_url: "https://www.figma.com/design/abc/x" });
    expect(r.status).toBe(201);
    id = r.json.data.id;
    cleanup.push(async () => { await call(A, "DELETE", `/api/projects/${id}`); });
    const d = await call(A, "GET", `/api/projects/${id}`);
    expect(d.json.data.events.map((e: any) => e.type)).toContain("project.created");
  });
  it("B gets 404 for A's project on every route", async () => {
    expect((await call(B, "GET", `/api/projects/${id}`)).status).toBe(404);
    expect((await call(B, "PATCH", `/api/projects/${id}`, { name: "x" })).status).toBe(404);
    expect((await call(B, "POST", `/api/projects/${id}/duplicate`)).status).toBe(404);
    expect((await call(B, "POST", `/api/projects/${id}/archive`, { archived: true })).status).toBe(404);
    expect((await call(B, "DELETE", `/api/projects/${id}`)).status).toBe(404);
    expect((await call(B, "GET", "/api/projects")).json.data.find((p: any) => p.id === id)).toBeUndefined();
  });
  it("PATCH updates allowed fields only (status is ignored)", async () => {
    const r = await call(A, "PATCH", `/api/projects/${id}`, { name: "api-a2", status: "completed", owner_id: B.id });
    expect(r.status).toBe(200);
    expect(r.json.data.name).toBe("api-a2");
    expect(r.json.data.status).toBe("draft");
    expect(r.json.data.owner_id).toBe(A.id);
  });
  it("registers a valid PNG, and serves a signed URL", async () => {
    const path = `${A.id}/${id}/${crypto.randomUUID()}-shot.png`;
    expect((await A.sb.storage.from("project-files").upload(path, PNG, { contentType: "image/png" })).error).toBeNull();
    const r = await call(A, "POST", `/api/projects/${id}/files`, { storage_path: path, file_name: "shot.png", size_bytes: PNG.length });
    expect(r.status).toBe(201);
    const u = await call(A, "GET", `/api/projects/${id}/files/${r.json.data.id}/url`);
    expect(u.status).toBe(200);
    expect((await fetch(u.json.data.url)).status).toBe(200);
  });
  it("rejects and deletes a file whose content does not match its extension", async () => {
    const path = `${A.id}/${id}/${crypto.randomUUID()}-evil.png`;
    await A.sb.storage.from("project-files").upload(path, new Blob(["<html><script>alert(1)</script></html>"], { type: "image/png" }));
    const r = await call(A, "POST", `/api/projects/${id}/files`, { storage_path: path, file_name: "evil.png", size_bytes: 39 });
    expect(r.status).toBe(422);
    expect(r.json.error.code).toBe("content_mismatch");
    expect((await A.sb.storage.from("project-files").download(path)).error).not.toBeNull(); // object removed
  });
  it("rejects a storage path outside the caller's project folder", async () => {
    const r = await call(B, "POST", `/api/projects/${id}/files`, { storage_path: `${A.id}/${id}/${crypto.randomUUID()}-x.png`, file_name: "x.png", size_bytes: 10 });
    expect(r.status).toBe(422);
  });
  it("rejects a disallowed extension", async () => {
    const path = `${A.id}/${id}/${crypto.randomUUID()}-x.exe`;
    const r = await call(A, "POST", `/api/projects/${id}/files`, { storage_path: path, file_name: "x.exe", size_bytes: 10 });
    expect(r.status).toBe(422);
  });
  it("duplicates, archives, restores", async () => {
    const dup = await call(A, "POST", `/api/projects/${id}/duplicate`);
    expect(dup.status).toBe(201);
    expect(dup.json.data.name).toBe("api-a2 (copy)");
    cleanup.push(async () => { await call(A, "DELETE", `/api/projects/${dup.json.data.id}`); });
    const arc = await call(A, "POST", `/api/projects/${dup.json.data.id}/archive`, { archived: true });
    expect(arc.json.data.status).toBe("archived");
    expect((await call(A, "GET", "/api/projects")).json.data.find((p: any) => p.id === dup.json.data.id)).toBeUndefined();
    expect((await call(A, "GET", "/api/projects?archived=true")).json.data.find((p: any) => p.id === dup.json.data.id)).toBeDefined();
    expect((await call(A, "POST", `/api/projects/${dup.json.data.id}/archive`, { archived: false })).json.data.status).toBe("draft");
  });
  it("stats come from real rows and exclude other users", async () => {
    const sa = (await call(A, "GET", "/api/stats")).json.data;
    const sb = (await call(B, "GET", "/api/stats")).json.data;
    expect(Number(sa.total_projects)).toBeGreaterThanOrEqual(2);
    expect(Number(sb.total_projects)).toBe(0);
    expect(sa.success_rate).toBeNull(); // nothing completed/failed yet
  });
  it("deleting a project removes its files from storage", async () => {
    const files = (await call(A, "GET", `/api/projects/${id}`)).json.data.files;
    expect(files.length).toBe(1);
    const path = files[0].storage_path;
    expect((await call(A, "DELETE", `/api/projects/${id}`)).status).toBe(204);
    expect((await A.sb.storage.from("project-files").download(path)).error).not.toBeNull();
    expect((await call(A, "GET", `/api/projects/${id}`)).status).toBe(404);
  });
});

describe("pages", () => {
  const page = async (a: Actor | null, path: string) => {
    const res = await fetch(BASE + path, { headers: a ? { cookie: a.cookie } : {}, redirect: "manual" });
    return { status: res.status, location: res.headers.get("location"), html: await res.text(), headers: res.headers };
  };
  it("anonymous users are redirected to /login from protected pages", async () => {
    for (const p of ["/", "/projects", "/new", "/settings", "/agents"]) {
      const r = await page(null, p);
      expect([307, 308], p).toContain(r.status);
      expect(r.location).toContain("/login");
    }
  });
  it("login and signup are public", async () => {
    for (const p of ["/login", "/signup"]) expect((await page(null, p)).status).toBe(200);
  });
  it("signed-in user gets every section, with real data on the dashboard", async () => {
    const proj = await call(A, "POST", "/api/projects", { name: "page-check", input_type: "pdf" });
    cleanup.push(async () => { await call(A, "DELETE", `/api/projects/${proj.json.data.id}`); });
    const home = await page(A, "/");
    expect(home.status).toBe(200);
    expect(home.html).toContain("page-check"); // recent projects list is real
    for (const p of ["/projects", "/new", "/settings", "/agents", "/design-system", "/preview-qa", "/export", "/wordpress", "/reports", `/projects/${proj.json.data.id}`]) {
      const r = await page(A, p);
      expect(r.status, p).toBe(200);
    }
  });
  it("unknown project id renders 404", async () => {
    expect((await page(A, "/projects/00000000-0000-0000-0000-000000000000")).status).toBe(404);
  });
  it("sends security headers", async () => {
    const r = await page(null, "/login");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("x-frame-options")).toBe("DENY");
  });
});

describe("Phase 2: AI settings RLS", () => {
  it("A can store a secret row but can never select its ciphertext", async () => {
    const up = await A.sb.from("provider_secrets").insert({ owner_id: A.id, provider: "openrouter", ciphertext: "v1.test", last4: "abcd" });
    expect(up.error).toBeNull();
    cleanup.push(async () => { await A.sb.from("provider_secrets").delete().eq("provider", "openrouter"); });
    expect((await A.sb.from("provider_secrets").select("ciphertext")).error).not.toBeNull();
    expect((await A.sb.from("provider_secrets").select("last4")).data).toEqual([{ last4: "abcd" }]);
    expect((await A.sb.from("provider_secrets").select("*")).error).not.toBeNull();
    const rep = await A.sb.from("provider_secrets").update({ ciphertext: "v1.test", last4: "abcd" }).eq("provider", "openrouter").select("provider");
    expect(rep.data).toEqual([{ provider: "openrouter" }]); // key replacement path used by PUT /api/settings/ai
  });
  it("B cannot see, overwrite or fetch A's secret", async () => {
    expect((await B.sb.from("provider_secrets").select("last4")).data).toEqual([]);
    expect((await B.sb.rpc("get_provider_secret", { p_provider: "openrouter" })).data).toBeNull();
    expect((await B.sb.from("provider_secrets").insert({ owner_id: A.id, provider: "openrouter", ciphertext: "evil", last4: "evil" })).error).not.toBeNull();
    expect((await B.sb.from("provider_secrets").update({ ciphertext: "evil" }).eq("provider", "openrouter").select("provider")).data ?? []).toEqual([]);
    expect((await A.sb.rpc("get_provider_secret", { p_provider: "openrouter" })).data).toBe("v1.test");
  });
  it("anonymous callers cannot call get_provider_secret", async () => {
    const anon = createClient(URL_, KEY, { auth: { persistSession: false } });
    expect((await anon.rpc("get_provider_secret", { p_provider: "openrouter" })).error).not.toBeNull();
  });
  it("model_configurations and model_usage are owner-only and bounded", async () => {
    expect((await A.sb.from("model_configurations").upsert({ owner_id: A.id, scope: "default", model: "a/b" }, { onConflict: "owner_id,scope" })).error).toBeNull();
    cleanup.push(async () => { await A.sb.from("model_configurations").delete().eq("owner_id", A.id); });
    expect((await B.sb.from("model_configurations").select("*")).data).toEqual([]);
    expect((await A.sb.from("model_configurations").insert({ owner_id: A.id, scope: "bogus", model: "a/b" })).error).not.toBeNull();
    expect((await A.sb.from("model_configurations").upsert({ owner_id: A.id, scope: "page_build", model: "a/b", temperature: 9 })).error).not.toBeNull();
    expect((await A.sb.from("model_usage").insert({ agent: "page_build", model: "a/b", status: "ok", cost_usd: 0.5 })).error).toBeNull();
    cleanup.push(async () => { /* usage is append-only for users; rows are removed with the test user's cascade */ });
    expect((await B.sb.from("model_usage").select("*")).data).toEqual([]);
    expect((await B.sb.from("model_usage_summary").select("*")).data).toEqual([]);
    expect((await A.sb.from("model_usage").update({ cost_usd: 0 }).eq("owner_id", A.id).select()).data ?? []).toEqual([]);
    expect((await A.sb.from("model_usage").delete().eq("owner_id", A.id).select()).data ?? []).toEqual([]);
  });
});

describe("Phase 2: AI API routes", () => {
  it("require auth and same-origin", async () => {
    for (const [m, p] of [["GET", "/api/settings/ai"], ["GET", "/api/ai/models"], ["GET", "/api/ai/usage"], ["POST", "/api/settings/ai/test"]] as const)
      expect((await call(null, m, p)).status, p).toBe(401);
    expect((await call(A, "PUT", "/api/settings/ai", { api_key: "sk-or-v1-abcdefghijklmnop1234" }, { origin: false })).status).toBe(403);
  });
  it("never returns the secret and validates key shape", async () => {
    const r = await call(A, "GET", "/api/settings/ai");
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.json)).not.toContain("v1.test");
    expect(r.json.data).toMatchObject({ configured: true, last4: "abcd" });
    expect((await call(A, "PUT", "/api/settings/ai", { api_key: "nope" })).status).toBe(422);
  });
  it("rejects a key OpenRouter does not accept, and keeps the old one", async () => {
    const r = await call(A, "PUT", "/api/settings/ai", { api_key: "sk-or-v1-0000000000000000000000000000" });
    expect([422, 502]).toContain(r.status);
    expect((await call(A, "GET", "/api/settings/ai")).json.data.last4).toBe("abcd");
  });
  it("lists the live catalogue with capability flags", async () => {
    const r = await call(A, "GET", "/api/ai/models");
    expect(r.status).toBe(200);
    expect(r.json.data.length).toBeGreaterThan(50);
    expect(r.json.data[0]).toHaveProperty("tools");
  });
  it("validates model settings: unknown agent, unknown model, bad params", async () => {
    expect((await call(A, "PUT", "/api/ai/agents/nope/model", { model: "a/b" })).status).toBe(404);
    expect((await call(A, "PUT", "/api/ai/agents/default/model", { model: "not/a-real-model-xyz" })).status).toBe(422);
    expect((await call(A, "PUT", "/api/ai/agents/default/model", { model: "a/b", temperature: 5 })).status).toBe(422);
    expect((await call(A, "DELETE", "/api/ai/agents/default/model")).status).toBe(404);
  });
  it("saves a real catalogue model for an agent and resets it", async () => {
    const id = (await call(A, "GET", "/api/ai/models")).json.data[0].id;
    const put = await call(A, "PUT", "/api/ai/agents/page_build/model", { model: id, fallback_model: id, max_retries: 1 });
    expect(put.status).toBe(200);
    expect(put.json.data).toMatchObject({ scope: "page_build", model: id, max_retries: 1 });
    expect((await call(A, "DELETE", "/api/ai/agents/page_build/model")).status).toBe(200);
  });
  it("usage endpoint returns only the caller's rows", async () => {
    const a = await call(A, "GET", "/api/ai/usage");
    expect(a.json.data.summary.length).toBeGreaterThan(0);
    expect((await call(B, "GET", "/api/ai/usage")).json.data.summary).toEqual([]);
  });
});

describe("Phase 2: test prompt route", () => {
  it("requires auth and same-origin", async () => {
    expect((await call(null, "POST", "/api/ai/test")).status).toBe(401);
    expect((await call(A, "POST", "/api/ai/test", undefined, { origin: false })).status).toBe(403);
  });
  it("returns a clear error when no key or model is configured", async () => {
    const r = await call(B, "POST", "/api/ai/test");
    expect([404]).toContain(r.status);
    expect(["no_key", "no_model"]).toContain(r.json.error.code);
  });
});
