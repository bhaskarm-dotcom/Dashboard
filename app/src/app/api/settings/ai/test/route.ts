import type { NextRequest } from "next/server";
import { fail, guard, ok } from "@/lib/server/api";
import { getUserKey, testKey } from "@/lib/server/openrouter";

export async function POST(req: NextRequest) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  let key: string | null;
  try {
    key = await getUserKey(g.supabase, g.user.id);
  } catch {
    return fail(500, "decrypt", "Stored key could not be decrypted. Re-enter it in Settings.");
  }
  if (!key) return fail(404, "no_key", "No OpenRouter key saved");
  try {
    return ok(await testKey(key));
  } catch (e) {
    return (e as Error).message === "invalid_key"
      ? fail(422, "invalid_key", "OpenRouter rejected the saved key")
      : fail(502, "upstream", "Could not reach OpenRouter");
  }
}
