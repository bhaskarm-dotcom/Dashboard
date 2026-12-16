import type { NextRequest } from "next/server";
import { fail, guard, isUuid, ok, parse } from "@/lib/server/api";
import { bytesMatchExt, extOf, mimeFor, pathIsValid, registerFileSchema } from "@/lib/validation/files";

/**
 * Registers a file the browser already uploaded straight to Storage (avoids serverless body limits).
 * The server re-reads the first bytes and deletes the object if it is not what its extension claims.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "not_found", "Project not found");
  const p = await parse(req, registerFileSchema);
  if ("res" in p) return p.res;
  const { storage_path, file_name, size_bytes, kind } = p.value;

  if (!pathIsValid(storage_path, g.user.id, id)) return fail(422, "bad_path", "Invalid storage path");
  const ext = extOf(file_name);
  if (!ext) return fail(422, "bad_type", "Only PNG, JPG, JPEG, WebP, PDF and .fig files are allowed");
  const { data: project } = await g.supabase.from("projects").select("id").eq("id", id).maybeSingle();
  if (!project) return fail(404, "not_found", "Project not found");

  const reject = async (code: string, message: string) => {
    await g.supabase.storage.from("project-files").remove([storage_path]);
    return fail(422, code, message);
  };

  const signed = await g.supabase.storage.from("project-files").createSignedUrl(storage_path, 60);
  if (!signed.data) return fail(422, "not_uploaded", "Upload not found");
  const head = await fetch(signed.data.signedUrl, { headers: { Range: "bytes=0-4095" } });
  if (!head.ok) return fail(422, "not_uploaded", "Upload not found");
  const bytes = new Uint8Array(await head.arrayBuffer());
  if (!bytesMatchExt(ext, bytes)) return reject("content_mismatch", "File content does not match its extension");
  const total = Number(head.headers.get("content-range")?.split("/")[1] ?? head.headers.get("content-length") ?? 0);
  if (total && total !== size_bytes) return reject("size_mismatch", "File size does not match");

  const { data, error } = await g.supabase
    .from("project_files")
    .insert({ project_id: id, storage_path, file_name, mime_type: mimeFor(ext), size_bytes, kind })
    .select()
    .single();
  if (error) return reject("db", "Could not save file");
  await g.supabase.from("project_events").insert({ project_id: id, type: "file.uploaded", message: `Uploaded ${file_name}` });
  return ok(data, 201);
}
