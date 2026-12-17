import type { NextRequest } from "next/server";
import { fail, guard, ok } from "@/lib/server/api";
import { chat, getUserKey, resolveConfig } from "@/lib/server/openrouter";

/** One tiny real call through the default model (with retry, fallback and usage logging). */
export async function POST(req: NextRequest) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  let key: string | null;
  try {
    key = await getUserKey(g.supabase, g.user.id);
  } catch {
    return fail(500, "decrypt", "Stored key could not be decrypted. Re-enter it in Settings.");
  }
  if (!key) return fail(404, "no_key", "Save an OpenRouter key first");
  const config = await resolveConfig(g.supabase, "default");
  if (!config) return fail(404, "no_model", "Set a default model first");
  try {
    const r = await chat({
      sb: g.supabase, ownerId: g.user.id, agent: "test", key,
      config: { ...config, max_tokens: Math.min(config.max_tokens, 200) },
      messages: [{ role: "user", content: "Reply with the single word: pong" }],
    });
    return ok({ reply: (r.content ?? "").slice(0, 200), model: r.model, used_fallback: r.used_fallback, prompt_tokens: r.prompt_tokens, completion_tokens: r.completion_tokens, cost_usd: r.cost_usd });
  } catch (e) {
    return fail(502, "model_call_failed", `Model call failed (${(e as Error).message})`);
  }
}
