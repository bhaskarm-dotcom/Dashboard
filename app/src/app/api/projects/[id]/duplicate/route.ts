import type { NextRequest } from "next/server";
import { fail, guard, isUuid, ok } from "@/lib/server/api";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "not_found", "Project not found");
  const { data: src } = await g.supabase.from("projects").select("*").eq("id", id).maybeSingle();
  if (!src) return fail(404, "not_found", "Project not found");
  const { data, error } = await g.supabase
    .from("projects")
    .insert({
      name: `${src.name} (copy)`.slice(0, 120),
      description: src.description,
      input_type: src.input_type,
      figma_url: src.figma_url,
    })
    .select()
    .single();
  if (error) return fail(500, "db", "Could not duplicate project");
  await g.supabase
    .from("project_events")
    .insert({ project_id: data.id, type: "project.duplicated", message: `Duplicated from "${src.name}"`, metadata: { source_id: id } });
  return ok(data, 201);
}
