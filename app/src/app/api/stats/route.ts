import type { NextRequest } from "next/server";
import { fail, guard, ok } from "@/lib/server/api";

export async function GET(req: NextRequest) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const [stats, recent, events] = await Promise.all([
    g.supabase.from("project_stats").select("*").single(),
    g.supabase.from("projects").select("id,name,status,input_type,updated_at").neq("status", "archived").order("updated_at", { ascending: false }).limit(5),
    g.supabase.from("project_events").select("id,project_id,type,message,created_at").order("created_at", { ascending: false }).limit(8),
  ]);
  if (stats.error) return fail(500, "db", "Could not load stats");
  const s = stats.data;
  const finished = Number(s.completed) + Number(s.failed);
  return ok({
    ...s,
    success_rate: finished ? Math.round((Number(s.completed) / finished) * 100) : null,
    recent_projects: recent.data ?? [],
    recent_events: events.data ?? [],
  });
}
