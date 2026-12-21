import type { NextRequest } from "next/server";
import { z } from "zod";
import { fail, guard, isUuid, ok, parse } from "@/lib/server/api";
import { bridgePost } from "@/lib/server/bridge-client";
import { planDocuments } from "@/lib/server/doc-plan";
import { errorResponse, projectSite } from "@/lib/server/wp-connections";
import { designDataSchema } from "@/lib/validation/design";

export const maxDuration = 90;
const body = z.object({ mode: z.enum(["preview", "apply"]), key: z.string().min(3).max(80), requestId: z.string().uuid().optional(), confirm: z.string().max(80).optional() });

async function load(g: { supabase: import("@supabase/supabase-js").SupabaseClient }, id: string) {
  const { data: project } = await g.supabase.from("projects").select("status").eq("id", id).maybeSingle();
  if (!project) return { res: fail(404, "not_found", "Project not found") };
  const { data: ex } = await g.supabase.from("design_extracts").select("data").eq("project_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!ex) return { res: fail(409, "no_extract", "Extract the design first.") };
  const design = designDataSchema.safeParse(ex.data);
  if (!design.success) return { res: fail(500, "invalid_extract", "The saved design data is damaged. Extract it again.") };
  if (!design.data.sections.some((s) => s.tree)) return { res: fail(409, "needs_reextract", "This design was extracted before layout detail was added. Extract it again.") };
  return { project, docs: planDocuments(design.data) };
}

/** The documents the design would produce, without touching the site. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "not_found", "Project not found");
  const l = await load(g, id);
  if ("res" in l) return l.res;
  return ok(l.docs.map(({ kind, key, title, summary, notes }) => ({ kind, key, title, summary, notes })));
}

/** One document per call. Always saved as a draft in WordPress; apply needs an approved review (+ typed site name for live sites). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "not_found", "Project not found");
  const p = await parse(req, body);
  if ("res" in p) return p.res;
  const { mode, key, requestId, confirm } = p.value;
  const l = await load(g, id);
  if ("res" in l) return l.res;
  const doc = l.docs.find((x) => x.key === key);
  if (!doc) return fail(404, "no_such_document", "That page is not in the extracted design.");
  const site = await projectSite(g.supabase, g.user.id, id);
  if (site.error) return fail(...site.error);

  if (mode === "apply") {
    if (l.project.status !== "in_progress") return fail(409, "not_approved", "Approve the design review before changing the site.");
    if (!requestId) return fail(422, "validation", "requestId is required to apply.");
    if (site.conn.is_production && confirm !== site.conn.label) return fail(422, "confirm_required", `This is marked as a live site. Type its name (${site.conn.label}) to confirm.`);
  }
  try {
    const r = await bridgePost(site.creds, "/d2e/v1/document", {
      dry_run: mode === "preview", idempotency_key: mode === "apply" ? requestId : undefined, kind: doc.kind, key: doc.key, title: doc.title, elements: doc.elements,
    }) as { op?: string; backup_id?: string | null };
    if (mode === "apply") await g.supabase.from("project_events").insert({ project_id: id, type: "wordpress.document.applied", message: `${doc.kind === "page" ? "Page" : doc.kind[0].toUpperCase() + doc.kind.slice(1)} "${doc.title}" saved as a draft on ${site.conn.label}${r.backup_id ? `, backup ${r.backup_id}` : ""}` });
    return ok({ mode, notes: doc.notes, ...r });
  } catch (e) {
    const [s, code, msg] = errorResponse(e);
    const detail = (e as { detail?: unknown }).detail;
    if (mode === "apply") await g.supabase.from("project_events").insert({ project_id: id, type: "wordpress.document.failed", message: `Saving "${doc.title}" to ${site.conn.label} failed (${code})` });
    return Response.json({ error: { code, message: msg, detail: Array.isArray(detail) ? detail.slice(0, 5) : undefined } }, { status: s });
  }
}
