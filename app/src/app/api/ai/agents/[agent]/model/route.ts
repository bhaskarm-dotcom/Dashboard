import type { NextRequest } from "next/server";
import { fail, guard, ok, parse } from "@/lib/server/api";
import { listModels } from "@/lib/server/openrouter";
import { modelConfigSchema, SCOPES, type Scope } from "@/lib/validation/ai";

const isScope = (s: string): s is Scope => (SCOPES as readonly string[]).includes(s);

export async function PUT(req: NextRequest, { params }: { params: Promise<{ agent: string }> }) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { agent } = await params;
  if (!isScope(agent)) return fail(404, "not_found", "Unknown agent");
  const p = await parse(req, modelConfigSchema);
  if ("res" in p) return p.res;
  let ids: Set<string>;
  try {
    ids = new Set((await listModels()).map((m) => m.id));
  } catch {
    return fail(502, "upstream", "Could not verify the model against OpenRouter");
  }
  for (const m of [p.value.model, p.value.fallback_model]) if (m && !ids.has(m)) return fail(422, "unknown_model", `Unknown model: ${m}`);
  const { data, error } = await g.supabase
    .from("model_configurations")
    .upsert({ ...p.value, owner_id: g.user.id, scope: agent, updated_at: new Date().toISOString() }, { onConflict: "owner_id,scope" })
    .select()
    .single();
  if (error) return fail(500, "db", "Could not save model settings");
  return ok(data);
}

/** Resets an agent to the default. The default itself cannot be removed. */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ agent: string }> }) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { agent } = await params;
  if (!isScope(agent) || agent === "default") return fail(404, "not_found", "Unknown agent");
  const { error } = await g.supabase.from("model_configurations").delete().eq("scope", agent);
  if (error) return fail(500, "db", "Could not reset");
  return ok({ scope: agent });
}
