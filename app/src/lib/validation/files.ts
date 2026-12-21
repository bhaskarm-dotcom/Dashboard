import { z } from "zod";

export const MAX_FILE_BYTES = 200 * 1024 * 1024;
export const ALLOWED_EXT = ["png", "jpg", "jpeg", "webp", "pdf", "fig"] as const;
export type AllowedExt = (typeof ALLOWED_EXT)[number];

const MIME: Record<AllowedExt, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  pdf: "application/pdf",
  fig: "application/octet-stream",
};

export function extOf(name: string): AllowedExt | null {
  const e = name.split(".").pop()?.toLowerCase();
  return e && (ALLOWED_EXT as readonly string[]).includes(e) ? (e as AllowedExt) : null;
}
export const mimeFor = (ext: AllowedExt) => MIME[ext];

/** Make a filename safe for use inside a storage path. */
export function safeName(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^\.+/, "").slice(-100);
  return cleaned || "file";
}

function indexOfBytes(b: Uint8Array, sig: number[]): number {
  for (let i = 0; i + sig.length <= b.length; i++) if (sig.every((v, j) => b[i + j] === v)) return i;
  return -1;
}

/** Verify the leading bytes really are the type the extension claims. */
export function bytesMatchExt(ext: AllowedExt, b: Uint8Array): boolean {
  const starts = (...sig: number[]) => sig.every((v, i) => b[i] === v);
  switch (ext) {
    case "png":
      return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case "jpg":
    case "jpeg":
      return starts(0xff, 0xd8, 0xff);
    case "webp":
      return starts(0x52, 0x49, 0x46, 0x46) && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50;
    case "pdf":
      return indexOfBytes(b.subarray(0, 1024), [0x25, 0x50, 0x44, 0x46, 0x2d]) >= 0; // "%PDF-" within first 1 KB
    case "fig":
      // .fig is a ZIP ("PK") container or a raw "fig-kiwi" / "fig-makee" stream
      return starts(0x50, 0x4b) || starts(0x66, 0x69, 0x67, 0x2d);
  }
}

export const registerFileSchema = z.object({
  storage_path: z.string().max(400),
  file_name: z.string().trim().min(1).max(255),
  size_bytes: z.number().int().positive().max(MAX_FILE_BYTES),
  kind: z.enum(["design", "asset"]).default("design"),
});

/** Storage path must be exactly {uid}/{projectId}/{uuid}-{safeName}. */
export function pathIsValid(path: string, uid: string, projectId: string): boolean {
  const prefix = `${uid}/${projectId}/`;
  if (!path.startsWith(prefix)) return false;
  return /^[0-9a-f-]{36}-[A-Za-z0-9._-]{1,100}$/.test(path.slice(prefix.length));
}
