import type { NextRequest } from "next/server";
import { fail, guard, isUuid } from "@/lib/server/api";

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { id, fileId } = await params;
  if (!isUuid(id) || !isUuid(fileId)) return fail(404, "not_found", "File not found");
  const { data: f } = await g.supabase.from("project_files").select("storage_path,file_name").eq("id", fileId).eq("project_id", id).maybeSingle();
  if (!f) return fail(404, "not_found", "File not found");
  await g.supabase.storage.from("project-files").remove([f.storage_path]);
  const { error } = await g.supabase.from("project_files").delete().eq("id", fileId);
  if (error) return fail(500, "db", "Could not delete file");
  await g.supabase.from("project_events").insert({ project_id: id, type: "file.deleted", message: `Removed ${f.file_name}` });
  return new Response(null, { status: 204 });
}
