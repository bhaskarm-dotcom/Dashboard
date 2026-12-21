import { unzipSync, zipSync } from "fflate";
import { createClient } from "@/lib/supabase/client";
import { api } from "@/lib/client-api";
import { extOf, MAX_FILE_BYTES, mimeFor, safeName } from "@/lib/validation/files";

// Supabase's project-wide upload limit (50 MB on the free plan) overrides the bucket limit.
const DIRECT_LIMIT = 45 * 1024 * 1024;

/** A big .fig is mostly images. The parser only needs canvas.fig, meta.json and the thumbnail, so upload just those. */
async function slimFig(file: File): Promise<File> {
  try {
    const files = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => ["canvas.fig", "meta.json", "thumbnail.png"].includes(f.name) });
    if (!files["canvas.fig"]) throw new Error("no canvas");
    const slim = zipSync(files);
    if (slim.length > DIRECT_LIMIT) throw new Error(`${file.name}: the design data alone is over 45 MB, which the storage limit does not allow`);
    return new File([slim.buffer as ArrayBuffer], file.name, { type: "application/octet-stream" });
  } catch (e) {
    if (e instanceof Error && e.message.includes("storage limit")) throw e;
    throw new Error(`${file.name}: this does not look like a Figma .fig file`);
  }
}

/** Client-side pre-checks (the server re-verifies content), direct-to-Storage upload, then register. */
export async function uploadProjectFile(projectId: string, original: File) {
  let file = original;
  const ext = extOf(file.name);
  if (!ext) throw new Error(`${file.name}: only PNG, JPG, JPEG, WebP, PDF and .fig files are allowed`);
  if (file.size === 0) throw new Error(`${file.name}: file is empty`);
  if (file.size > MAX_FILE_BYTES) throw new Error(`${file.name}: larger than 200 MB`);
  if (ext === "fig" && file.size > DIRECT_LIMIT) file = await slimFig(file);

  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Not signed in");
  const path = `${data.user.id}/${projectId}/${crypto.randomUUID()}-${safeName(file.name)}`;
  const up = await supabase.storage.from("project-files").upload(path, file, { contentType: mimeFor(ext), upsert: false });
  if (up.error) throw new Error(`${file.name}: upload failed`);
  try {
    const row = await api<object>(`/api/projects/${projectId}/files`, {
      json: { storage_path: path, file_name: file.name, size_bytes: file.size, kind: "design" },
    });
    return { ...row, slimmed: file !== original };
  } catch (e) {
    await supabase.storage.from("project-files").remove([path]); // no orphan objects when registration is rejected
    throw e;
  }
}
