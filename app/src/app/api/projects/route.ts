import type { NextRequest } from "next/server";
import { fail, guard, ok, parse } from "@/lib/server/api";
import { createProjectSchema, listQuerySchema } from "@/lib/validation/project";

export async function GET(req: NextRequest) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const q = listQuerySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!q.success) return fail(422, "validation", "Invalid query");
  let query = g.supabase.from("projects").select("*").order("created_at", { ascending: false }).limit(200);
  if (q.data.status) query = query.eq("status", q.data.status);
  else if (q.data.archived === "true") query = query.eq("status", "archived");
  else query = query.neq("status", "archived");
  if (q.data.q) query = query.ilike("name", `%${q.data.q.replace(/[%_\\]/g, "\\$&")}%`);
  const { data, error } = await query;
  if (error) return fail(500, "db", "Could not load projects");
  return ok(data);
}

export async function POST(req: NextRequest) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const p = await parse(req, createProjectSchema);
  if ("res" in p) return p.res;
  const { data, error } = await g.supabase
    .from("projects")
    .insert({
      name: p.value.name,
      description: p.value.description || null,
      input_type: p.value.input_type,
      figma_url: p.value.input_type === "figma_url" ? p.value.figma_url : null,
    })
    .select()
    .single();
  if (error) return fail(500, "db", "Could not create project");
  await g.supabase
    .from("project_events")
    .insert({ project_id: data.id, type: "project.created", message: `Project "${data.name}" created` });
  return ok(data, 201);
}
