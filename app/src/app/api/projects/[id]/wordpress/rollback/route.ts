import type { NextRequest } from "next/server";
import { z } from "zod";
import { fail, guard, isUuid, ok, parse } from "@/lib/server/api";
import { bridgePost } from "@/lib/server/bridge-client";
import { errorResponse, projectSite } from "@/lib/server/wp-connections";

export const maxDuration = 60;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "not_found", "Project not found");
  const p = await parse(req, z.object({ backupId: z.string().regex(/^[a-f0-9]{16}$/), confirm: z.string().max(80).optional() }));
  if ("res" in p) return p.res;
  const site = await projectSite(g.supabase, g.user.id, id);
  if (site.error) return fail(...site.error);
  if (site.conn.is_production && p.value.confirm !== site.conn.label) return fail(422, "confirm_required", `This is marked as a live site. Type its name (${site.conn.label}) to confirm.`);
  try {
    const r = await bridgePost(site.creds, `/d2e/v1/rollback/${p.value.backupId}`, {}) as { restored?: string; undo_backup_id?: string };
    await g.supabase.from("project_events").insert({ project_id: id, type: "wordpress.kit.rolled_back", message: `Global styles rolled back on ${site.conn.label} to backup ${p.value.backupId}` });
    return ok(r);
  } catch (e) {
    const [s, code, msg] = errorResponse(e);
    return fail(s, code, msg);
  }
}
