import type { NextRequest } from "next/server";
import { z } from "zod";
import { fail, guard, isUuid, ok, parse } from "@/lib/server/api";
import { extractFromFigma, summarise } from "@/lib/server/design-extract";
import { extractFromFig, readFigImages } from "@/lib/server/fig-parse";
import { figmaImageGetter, storeAssets } from "@/lib/server/assets";
import { getFigmaToken } from "@/lib/server/figma";
import { designDataSchema } from "@/lib/validation/design";

export const maxDuration = 120;

const MESSAGES: Record<string, [number, string]> = {
  figma_token_rejected: [409, "Figma rejected the connection. Reconnect Figma in Settings."],
  figma_no_access: [409, "The connected Figma account cannot open this file. Ask the owner to share it with that account."],
  figma_not_found: [404, "Figma file not found. Check the link."],
  figma_rate_limited: [429, "Figma is rate limiting requests. Try again in a minute."],
  figma_unreachable: [502, "Could not reach Figma."],
  node_not_found: [404, "That frame was not found in the file. Copy a fresh link to the frame."],
  no_frames: [422, "The file has no top-level frames. Link to a specific frame."],
  fig_not_a_fig: [422, "This file is not a Figma .fig file."],
  fig_no_canvas: [422, "This .fig file has no design data inside."],
  fig_corrupt: [422, "This .fig file looks damaged. Export it from Figma again (File > Save local copy)."],
  fig_unsupported: [422, "This .fig file uses a format version we cannot read yet."],
  fig_no_frames: [422, "No page designs were found in this file (only Bin, Draft or Style guide pages?)."],
  download_failed: [502, "Could not read the uploaded file from storage."],
  bad_figma_url: [422, "This is not a Figma file link."],
};

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "not_found", "Project not found");
  const { supabase: sb, user } = g;
  const { data: project } = await sb.from("projects").select("figma_url").eq("id", id).maybeSingle();
  if (!project) return fail(404, "not_found", "Project not found");
  const body = req.headers.get("content-length") === "0" ? { value: {} } : await parse(req, z.object({ fileId: z.string().uuid().optional() }));
  if ("res" in body) return body.res;

  const dir = `${user.id}/${id}/assets`;
  const put = async (path: string, bytes: Uint8Array, mime: string) => {
    const { error } = await sb.storage.from("project-files").upload(path, bytes, { contentType: mime, upsert: false });
    return !error || /already exists|Duplicate/i.test(error.message); // re-extract keeps the earlier copy
  };
  let data;
  try {
    if (body.value.fileId) {
      const { data: file } = await sb.from("project_files").select("file_name,storage_path").eq("id", body.value.fileId).eq("project_id", id).maybeSingle();
      if (!file) return fail(404, "not_found", "File not found");
      if (!/\.fig$/i.test(file.file_name)) return fail(422, "not_a_fig", "Only .fig files can be read so far. PDF and image files are not supported yet.");
      const dl = await sb.storage.from("project-files").download(file.storage_path);
      if (dl.error || !dl.data) throw new Error("download_failed");
      const zip = new Uint8Array(await dl.data.arrayBuffer());
      data = extractFromFig(zip, { fileName: file.file_name });
      const imgs = readFigImages(zip, new Set(data.assets.flatMap((a) => (a.imageRef ? [a.imageRef] : []))));
      data = await storeAssets(data, { get: async (r) => imgs.get(r) ?? null, put, dir });
    } else {
      if (!project.figma_url) return fail(422, "no_figma_url", "This project has no Figma link. Upload a .fig file and extract from it instead.");
      const token = await getFigmaToken(sb, user.id).catch(() => null);
      if (!token) return fail(409, "figma_not_connected", "Connect Figma in Settings first, or extract from an uploaded .fig file");
      data = await extractFromFigma(project.figma_url, token);
      const get = await figmaImageGetter(data.meta.fileKey, token).catch(() => async () => null);
      data = await storeAssets(data, { get, put, dir });
    }
  } catch (e) {
    const code = e instanceof Error ? e.message : "unknown";
    const [status, msg] = MESSAGES[code] ?? [502, "Could not read the design"];
    return fail(status, code, msg);
  }
  const parsed = designDataSchema.safeParse(data);
  if (!parsed.success) return fail(500, "invalid_extract", "Extracted data failed validation");
  const { error } = await sb.from("design_extracts").insert({ project_id: id, data: parsed.data });
  if (error) return fail(413, "db", "Could not save the extracted design (it may be too large)");
  await sb.from("project_events").insert({ project_id: id, type: "design.extracted", message: `Design extracted: ${data.sections.length} sections, ${data.text.length} text layers` });
  return ok(summarise(parsed.data));
}
