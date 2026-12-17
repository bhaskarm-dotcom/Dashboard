import type { NextRequest } from "next/server";
import { fail, guard, ok, parse } from "@/lib/server/api";
import { encrypt, secretAad } from "@/lib/server/crypto";
import { testKey } from "@/lib/server/openrouter";
import { apiKeySchema } from "@/lib/validation/ai";

/** Key is write-only: this never returns it, only whether one exists and its last 4 characters. */
export async function GET(req: NextRequest) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const [s, c] = await Promise.all([
    g.supabase.from("provider_secrets").select("last4,updated_at").eq("provider", "openrouter").maybeSingle(),
    g.supabase.from("model_configurations").select("*"),
  ]);
  if (s.error || c.error) return fail(500, "db", "Could not load AI settings");
  return ok({ configured: !!s.data, last4: s.data?.last4 ?? null, updated_at: s.data?.updated_at ?? null, configs: c.data });
}

export async function PUT(req: NextRequest) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const p = await parse(req, apiKeySchema);
  if ("res" in p) return p.res;
  const key = p.value.api_key;
  try {
    await testKey(key);
  } catch (e) {
    return (e as Error).message === "invalid_key"
      ? fail(422, "invalid_key", "OpenRouter rejected this key")
      : fail(502, "upstream", "Could not reach OpenRouter to verify the key");
  }
  let ciphertext: string;
  try {
    ciphertext = encrypt(key, secretAad(g.user.id, "openrouter"));
  } catch {
    return fail(500, "server_config", "Server encryption key is not configured");
  }
  // No upsert: ON CONFLICT would need SELECT on ciphertext, which users deliberately lack.
  const row = { ciphertext, last4: key.slice(-4), updated_at: new Date().toISOString() };
  const upd = await g.supabase.from("provider_secrets").update(row).eq("provider", "openrouter").select("provider");
  const { error } = upd.error || upd.data?.length ? upd : await g.supabase.from("provider_secrets").insert({ ...row, owner_id: g.user.id, provider: "openrouter" });
  if (error) return fail(500, "db", "Could not save the key");
  return ok({ configured: true, last4: key.slice(-4) });
}

export async function DELETE(req: NextRequest) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { error } = await g.supabase.from("provider_secrets").delete().eq("provider", "openrouter");
  if (error) return fail(500, "db", "Could not remove the key");
  return ok({ configured: false });
}
