import type { NextRequest } from "next/server";
import { fail, guard, isUuid, ok, parse } from "@/lib/server/api";
import { updateProjectSchema } from "@/lib/validation/project";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Ctx) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "not_found", "Project not found");
  const [project, files, events] = await Promise.all([
    g.supabase.from("projects").select("*").eq("id", id).maybeSingle(),
    g.supabase.from("project_files").select("*").eq("project_id", id).order("created_at", { ascending: false }),
    g.supabase.from("project_events").select("*").eq("project_id", id).order("created_at", { ascending: false }).limit(50),
  ]);
  if (!project.data) return fail(404, "not_found", "Project not found");
  return ok({ project: project.data, files: files.data ?? [], events: events.data ?? [] });
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "not_found", "Project not found");
  const p = await parse(req, updateProjectSchema);
  if ("res" in p) return p.res;
  const { data, error } = await g.supabase.from("projects").update(p.value).eq("id", id).select().maybeSingle();
  if (error) return fail(500, "db", "Could not update project");
  if (!data) return fail(404, "not_found", "Project not found");
  await g.supabase.from("project_events").insert({ project_id: id, type: "project.updated", message: "Project details updated" });
  return ok(data);
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "not_found", "Project not found");
  const { data: files } = await g.supabase.from("project_files").select("storage_path").eq("project_id", id);
  if (files?.length) await g.supabase.storage.from("project-files").remove(files.map((f) => f.storage_path));
  const { data: assets } = await g.supabase.storage.from("project-files").list(`${g.user.id}/${id}/assets`, { limit: 1000 });
  if (assets?.length) await g.supabase.storage.from("project-files").remove(assets.map((a) => `${g.user.id}/${id}/assets/${a.name}`));
  const { data, error } = await g.supabase.from("projects").delete().eq("id", id).select("id");
  if (error) return fail(500, "db", "Could not delete project");
  if (!data?.length) return fail(404, "not_found", "Project not found");
  return new Response(null, { status: 204 });
}
