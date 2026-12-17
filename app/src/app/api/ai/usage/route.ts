import type { NextRequest } from "next/server";
import { fail, guard, ok } from "@/lib/server/api";

export async function GET(req: NextRequest) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const [s, r] = await Promise.all([
    g.supabase.from("model_usage_summary").select("*").order("cost_usd", { ascending: false }),
    g.supabase.from("model_usage").select("id,agent,model,status,error_code,prompt_tokens,completion_tokens,cost_usd,latency_ms,attempts,used_fallback,created_at").order("created_at", { ascending: false }).limit(50),
  ]);
  if (s.error || r.error) return fail(500, "db", "Could not load usage");
  return ok({ summary: s.data, recent: r.data });
}
