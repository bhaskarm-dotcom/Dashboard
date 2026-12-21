import type { NextRequest } from "next/server";
import { fail, guard, isUuid, ok } from "@/lib/server/api";
import { checkConnection, errorResponse, loadCreds } from "@/lib/server/wp-connections";

export const maxDuration = 60;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { id: projectId } = await params;
  if (!isUuid(projectId)) return fail(404, "not_found", "Project not found");
  const { data: conn } = await g.supabase.from("wordpress_connections").select("id").eq("project_id", projectId).maybeSingle();
  if (!conn) return fail(404, "not_found", "No WordPress site connected to this project");
  const creds = await loadCreds(g.supabase, g.user.id, conn.id).catch(() => null);
  if (!creds) return fail(500, "server_config", "Could not read the saved credentials");
  try {
    const status = await checkConnection(creds);
    await g.supabase.from("wordpress_connections").update({ last_status: status, last_checked_at: new Date().toISOString() }).eq("id", conn.id);
    return ok(status);
  } catch (e) {
    const [s, code, msg] = errorResponse(e);
    await g.supabase.from("wordpress_connections").update({ last_status: { error: code }, last_checked_at: new Date().toISOString() }).eq("id", conn.id);
    return fail(s, code, msg);
  }
}
