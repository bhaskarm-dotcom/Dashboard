import type { DesignData } from "@/lib/validation/design";

export const MAX_IMAGES = 300;
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024; // matches nothing in the bucket; keeps one request's memory sane

/** Content decides the type, never the file name. The bucket only accepts PNG, JPEG and WebP. */
export function sniffImage(b: Uint8Array): { ext: string; mime: string } | null {
  const at = (i: number, ...v: number[]) => v.every((x, k) => b[i + k] === x);
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return { ext: "png", mime: "image/png" };
  if (at(0, 0xff, 0xd8, 0xff)) return { ext: "jpg", mime: "image/jpeg" };
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return { ext: "webp", mime: "image/webp" };
  return null;
}

type Deps = {
  /** Bytes of one image by its Figma imageRef, or null when the source does not have it. */
  get: (ref: string) => Promise<Uint8Array | null>;
  /** Stores bytes; "exists" counts as success so a re-extract does not fail. */
  put: (path: string, bytes: Uint8Array, mime: string) => Promise<boolean>;
  dir: string; // {userId}/{projectId}/assets
};

/** Downloads every referenced image once, stores it, and records the path on each asset. Anything skipped becomes an uncertainty. */
export async function storeAssets(d: DesignData, { get, put, dir }: Deps): Promise<DesignData> {
  const refs = [...new Set(d.assets.flatMap((a) => (a.kind === "image" && a.imageRef ? [a.imageRef] : [])))];
  const unc = (code: string, message: string) => d.uncertainties.push({ code, message, nodeId: null });
  const paths = new Map<string, string>(), missing: string[] = [], unsupported: string[] = [];
  const todo = refs.slice(0, MAX_IMAGES);

  for (let i = 0; i < todo.length; i += 5) {
    await Promise.all(todo.slice(i, i + 5).map(async (ref) => {
      if (!/^[A-Za-z0-9]{8,64}$/.test(ref)) return void missing.push(ref); // the ref becomes part of a storage path
      let bytes: Uint8Array | null = null;
      try { bytes = await get(ref); } catch { /* counted as missing */ }
      if (!bytes || bytes.length > MAX_IMAGE_BYTES) return void missing.push(ref);
      const type = sniffImage(bytes);
      if (!type) return void unsupported.push(ref);
      const path = `${dir}/${ref}.${type.ext}`;
      if (await put(path, bytes, type.mime)) paths.set(ref, path); else missing.push(ref);
    }));
  }

  for (const a of d.assets) if (a.kind === "image" && a.imageRef && paths.has(a.imageRef)) a.storagePath = paths.get(a.imageRef);
  d.uncertainties = d.uncertainties.filter((u) => u.code !== "assets_not_downloaded" && u.code !== "image_missing");
  if (refs.length > MAX_IMAGES) unc("images_capped", `${refs.length} images are used; only the first ${MAX_IMAGES} were downloaded`);
  if (missing.length) unc("images_not_downloaded", `${missing.length} image(s) could not be downloaded (not in the source, too large, or a storage error)`);
  if (unsupported.length) unc("images_unsupported_type", `${unsupported.length} image(s) are not PNG, JPEG or WebP (e.g. GIF) and were not stored`);
  return d;
}

/** Figma REST: imageRef -> short-lived URL for every image fill in the file. */
export async function figmaImageGetter(fileKey: string, token: string, f: typeof fetch = fetch) {
  const res = await f(`https://api.figma.com/v1/files/${fileKey}/images`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`figma_${res.status}`);
  const urls: Record<string, unknown> = (await res.json())?.meta?.images ?? {};
  return async (ref: string) => {
    const u = urls[ref];
    if (typeof u !== "string" || !/^https:\/\//.test(u)) return null;
    const r = await f(u, { signal: AbortSignal.timeout(30_000) });
    return r.ok ? new Uint8Array(await r.arrayBuffer()) : null;
  };
}
