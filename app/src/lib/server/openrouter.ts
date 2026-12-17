import type { SupabaseClient } from "@supabase/supabase-js";
import { decrypt, secretAad } from "@/lib/server/crypto";
import type { ModelConfig } from "@/lib/validation/ai";

const BASE = "https://openrouter.ai/api/v1";

export type CatalogModel = {
  id: string; name: string; context_length: number;
  prompt_per_mtok: number; completion_per_mtok: number;
  tools: boolean; structured_outputs: boolean; vision: boolean; reasoning: boolean;
};

/* eslint-disable @typescript-eslint/no-explicit-any -- OpenRouter JSON is untrusted; fields are checked below */
function toCatalog(m: any): CatalogModel | null {
  if (typeof m?.id !== "string") return null;
  const sp: string[] = Array.isArray(m.supported_parameters) ? m.supported_parameters : [];
  const per = (v: unknown) => (Number(v) || 0) * 1_000_000;
  return {
    id: m.id, name: String(m.name ?? m.id), context_length: Number(m.context_length) || 0,
    prompt_per_mtok: per(m.pricing?.prompt), completion_per_mtok: per(m.pricing?.completion),
    tools: sp.includes("tools"), structured_outputs: sp.includes("structured_outputs") || sp.includes("response_format"),
    vision: Array.isArray(m.architecture?.input_modalities) && m.architecture.input_modalities.includes("image"),
    reasoning: sp.includes("reasoning"),
  };
}

// shortcut: per-instance cache of the public catalogue; fine for one web instance, move to Redis in Phase 3.
let cache: { at: number; models: CatalogModel[] } | null = null;
export async function listModels(f: typeof fetch = fetch): Promise<CatalogModel[]> {
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache.models;
  const res = await f(`${BASE}/models`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`catalogue_${res.status}`);
  const body = await res.json();
  const models = (Array.isArray(body?.data) ? body.data : []).map(toCatalog).filter(Boolean) as CatalogModel[];
  models.sort((a, b) => a.id.localeCompare(b.id));
  cache = { at: Date.now(), models };
  return models;
}

export type KeyInfo = { label: string | null; usage: number | null; limit: number | null; is_free_tier: boolean };
/** Validates a key against OpenRouter. Throws an Error whose message is a safe code, never the key. */
export async function testKey(key: string, f: typeof fetch = fetch): Promise<KeyInfo> {
  let res: Response;
  try {
    res = await f(`${BASE}/key`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new Error("unreachable");
  }
  if (res.status === 401 || res.status === 403) throw new Error("invalid_key");
  if (!res.ok) throw new Error(`upstream_${res.status}`);
  const d = (await res.json())?.data ?? {};
  return {
    label: typeof d.label === "string" ? d.label.replace(/sk-or-[\w-]+/g, "sk-or-…") : null,
    usage: typeof d.usage === "number" ? d.usage : null,
    limit: typeof d.limit === "number" ? d.limit : null,
    is_free_tier: !!d.is_free_tier,
  };
}

export async function getUserKey(sb: SupabaseClient, ownerId: string): Promise<string | null> {
  const { data, error } = await sb.rpc("get_provider_secret", { p_provider: "openrouter" });
  if (error || !data) return null;
  return decrypt(data as string, secretAad(ownerId, "openrouter"));
}

/** Resolves the config for an agent: its own row, else the default row, else null. */
export async function resolveConfig(sb: SupabaseClient, agent: string): Promise<ModelConfig | null> {
  const { data } = await sb.from("model_configurations").select("*").in("scope", [agent, "default"]);
  const row = data?.find((r) => r.scope === agent) ?? data?.find((r) => r.scope === "default");
  return row ? { ...row, temperature: Number(row.temperature) } : null;
}

export type ChatInput = {
  sb: SupabaseClient; ownerId: string; agent: string; projectId?: string | null;
  messages: unknown[]; tools?: unknown[]; response_format?: unknown;
  config: ModelConfig; key: string;
  fetchImpl?: typeof fetch; sleep?: (ms: number) => Promise<void>;
};
export type ChatResult = { content: string | null; tool_calls: unknown[]; model: string; used_fallback: boolean; prompt_tokens: number; completion_tokens: number; cost_usd: number };

const retriable = (s: number) => s === 408 || s === 429 || s >= 500;

/**
 * One model call with retry (transient errors only) and one fallback model.
 * Logs usage metadata (never prompts, responses or the key). Errors carry a safe code only.
 */
export async function chat(i: ChatInput): Promise<ChatResult> {
  const f = i.fetchImpl ?? fetch;
  const sleep = i.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const models = [i.config.model, ...(i.config.fallback_model && i.config.fallback_model !== i.config.model ? [i.config.fallback_model] : [])];
  let attempts = 0, lastCode = "unknown", lastModel = models[0];
  const t0 = Date.now();
  const log = (row: Record<string, unknown>) =>
    i.sb.from("model_usage").insert({ agent: i.agent, project_id: i.projectId ?? null, latency_ms: Date.now() - t0, attempts, ...row })
      .then(() => undefined, () => undefined);

  for (const [mi, model] of models.entries()) {
    lastModel = model;
    for (let n = 0; n <= i.config.max_retries; n++) {
      attempts++;
      let status = 0;
      try {
        const res = await f(`${BASE}/chat/completions`, {
          method: "POST",
          headers: { Authorization: `Bearer ${i.key}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model, messages: i.messages, tools: i.tools, response_format: i.response_format,
            temperature: i.config.temperature, max_tokens: i.config.max_tokens, usage: { include: true },
          }),
          signal: AbortSignal.timeout(i.config.timeout_ms),
        });
        status = res.status;
        if (res.ok) {
          const b = await res.json();
          const msg = b?.choices?.[0]?.message;
          if (!msg) { lastCode = "empty_response"; }
          else {
            const u = b.usage ?? {};
            const r: ChatResult = {
              content: typeof msg.content === "string" ? msg.content : null,
              tool_calls: Array.isArray(msg.tool_calls) ? msg.tool_calls : [],
              model: typeof b.model === "string" ? b.model : model, used_fallback: mi > 0,
              prompt_tokens: Number(u.prompt_tokens) || 0, completion_tokens: Number(u.completion_tokens) || 0, cost_usd: Number(u.cost) || 0,
            };
            await log({ model, status: "ok", used_fallback: mi > 0, prompt_tokens: r.prompt_tokens, completion_tokens: r.completion_tokens, cost_usd: r.cost_usd });
            return r;
          }
        } else {
          lastCode = `http_${status}`;
          if (status === 401 || status === 402 || status === 403) { // key/credit problems: no model will work
            await log({ model, status: "error", error_code: lastCode, used_fallback: mi > 0 });
            throw new Error(lastCode);
          }
          if (!retriable(status)) break; // e.g. 400/404 for this model: try the fallback
        }
      } catch (e) {
        if (e instanceof Error && /^http_40[123]$/.test(e.message)) throw e;
        lastCode = (e as Error)?.name === "TimeoutError" ? "timeout" : "network";
      }
      if (n < i.config.max_retries) await sleep(500 * 2 ** n);
    }
  }
  await log({ model: lastModel, status: "error", error_code: lastCode, used_fallback: models.length > 1 });
  throw new Error(lastCode);
}
