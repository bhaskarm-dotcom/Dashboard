import type { NextRequest } from "next/server";
import { z } from "zod";
import { fail, guard, isUuid, ok, parse } from "@/lib/server/api";
import { bridgePost } from "@/lib/server/bridge-client";
import { planKit } from "@/lib/server/kit-plan";
import { errorResponse, projectSite } from "@/lib/server/wp-connections";
import { designDataSchema } from "@/lib/validation/design";

export const maxDuration = 90;
const body = z.object({ mode: z.enum(["preview", "apply"]), requestId: z.string().uuid().optional(), confirm: z.string().max(80).optional() });

/** Global colours and fonts: preview is always allowed; apply needs an approved review (and, for a live site, the typed site name). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "not_found", "Project not found");
  const p = await parse(req, body);
  if ("res" in p) return p.res;
  const { mode, requestId, confirm } = p.value;
  const { supabase: sb, user } = g;

  const { data: project } = await sb.from("projects").select("status").eq("id", id).maybeSingle();
  if (!project) return fail(404, "not_found", "Project not found");
  const { data: ex } = await sb.from("design_extracts").select("data").eq("project_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!ex) return fail(409, "no_extract", "Extract the design first.");
  const design = designDataSchema.safeParse(ex.data);
  if (!design.success) return fail(500, "invalid_extract", "The saved design data is damaged. Extract it again.");
  const site = await projectSite(sb, user.id, id);
  if (site.error) return fail(...site.error);

  if (mode === "apply") {
    if (project.status !== "in_progress") return fail(409, "not_approved", "Approve the design review before changing the site.");
    if (!requestId) return fail(422, "validation", "requestId is required to apply.");
    if (site.conn.is_production && confirm !== site.conn.label) return fail(422, "confirm_required", `This is marked as a live site. Type its name (${site.conn.label}) to confirm.`);
  }

  const plan = planKit(design.data);
  try {
    const r = await bridgePost(site.creds, "/d2e/v1/kit", {
      dry_run: mode === "preview", idempotency_key: mode === "apply" ? requestId : undefined, colors: plan.colors, typography: plan.typography,
    }) as { changes?: unknown[]; unchanged?: number; backup_id?: string | null; repeated?: boolean };
    if (mode === "apply") await sb.from("project_events").insert({ project_id: id, type: "wordpress.kit.applied", message: `Global styles applied to ${site.conn.label}: ${r.changes?.length ?? 0} change(s)${r.backup_id ? `, backup ${r.backup_id}` : ""}` });
    return ok({ mode, notes: plan.notes, ...r });
  } catch (e) {
    const [s, code, msg] = errorResponse(e);
    const detail = (e as { detail?: unknown }).detail;
    if (mode === "apply") await sb.from("project_events").insert({ project_id: id, type: "wordpress.kit.failed", message: `Applying global styles to ${site.conn.label} failed (${code})` });
    return Response.json({ error: { code, message: msg, detail: Array.isArray(detail) ? detail.slice(0, 5) : undefined } }, { status: s });
  }
}
