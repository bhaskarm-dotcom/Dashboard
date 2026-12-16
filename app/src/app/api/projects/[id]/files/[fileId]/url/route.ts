import type { NextRequest } from "next/server";
import { fail, guard, isUuid, ok } from "@/lib/server/api";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string; fileId: string }> }) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { id, fileId } = await params;
  if (!isUuid(id) || !isUuid(fileId)) return fail(404, "not_found", "File not found");
  const { data: f } = await g.supabase.from("project_files").select("storage_path").eq("id", fileId).eq("project_id", id).maybeSingle();
  if (!f) return fail(404, "not_found", "File not found");
  const { data } = await g.supabase.storage.from("project-files").createSignedUrl(f.storage_path, 300);
  if (!data) return fail(500, "storage", "Could not create download link");
  return ok({ url: data.signedUrl, expires_in: 300 });
}
