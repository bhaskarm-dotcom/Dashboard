import type { NextRequest } from "next/server";
import { fail, guard, isUuid, ok } from "@/lib/server/api";
import { bridgeGet } from "@/lib/server/bridge-client";
import { errorResponse, projectSite } from "@/lib/server/wp-connections";

export const maxDuration = 60;

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "not_found", "Project not found");
  const site = await projectSite(g.supabase, g.user.id, id);
  if (site.error) return fail(...site.error);
  try {
    const r = await bridgeGet(site.creds, "/d2e/v1/backups") as { backups?: { id: string; time: number; label: string }[] };
    return ok((r.backups ?? []).slice(0, 10).map((b) => ({ id: b.id, time: b.time, label: b.label })));
  } catch (e) {
    const [s, code, msg] = errorResponse(e);
    return fail(s, code, msg);
  }
}
