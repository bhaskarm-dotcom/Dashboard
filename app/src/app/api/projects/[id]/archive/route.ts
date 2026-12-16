import type { NextRequest } from "next/server";
import { z } from "zod";
import { fail, guard, isUuid, ok, parse } from "@/lib/server/api";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "not_found", "Project not found");
  const p = await parse(req, z.object({ archived: z.boolean() }));
  if ("res" in p) return p.res;
  const { data, error } = await g.supabase
    .from("projects")
    .update({ status: p.value.archived ? "archived" : "draft", archived_at: p.value.archived ? new Date().toISOString() : null })
    .eq("id", id)
    .select()
    .maybeSingle();
  if (error) return fail(500, "db", "Could not update project");
  if (!data) return fail(404, "not_found", "Project not found");
  await g.supabase
    .from("project_events")
    .insert({ project_id: id, type: p.value.archived ? "project.archived" : "project.restored", message: p.value.archived ? "Project archived" : "Project restored" });
  return ok(data);
}
