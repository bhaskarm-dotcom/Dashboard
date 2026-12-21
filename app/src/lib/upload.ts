import { createClient } from "@/lib/supabase/client";
import { api } from "@/lib/client-api";
import { extOf, MAX_FILE_BYTES, mimeFor, safeName } from "@/lib/validation/files";

/** Client-side pre-checks (the server re-verifies content), direct-to-Storage upload, then register. */
export async function uploadProjectFile(projectId: string, file: File) {
  const ext = extOf(file.name);
  if (!ext) throw new Error(`${file.name}: only PNG, JPG, JPEG, WebP, PDF and .fig files are allowed`);
  if (file.size === 0) throw new Error(`${file.name}: file is empty`);
  if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name}: larger than 200 MB`);

  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Not signed in");
  const path = `${data.user.id}/${projectId}/${crypto.randomUUID()}-${safeName(file.name)}`;
  const up = await supabase.storage.from("project-files").upload(path, file, { contentType: mimeFor(ext), upsert: false });
  if (up.error) throw new Error(`${file.name}: upload failed`);
  try {
    return await api(`/api/projects/${projectId}/files`, {
      json: { storage_path: path, file_name: file.name, size_bytes: file.size, kind: "design" },
    });
  } catch (e) {
    await supabase.storage.from("project-files").remove([path]); // no orphan objects when registration is rejected
    throw e;
  }
}
