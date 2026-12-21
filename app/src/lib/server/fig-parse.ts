import zlib from "node:zlib";
import { unzipSync } from "fflate";
import { compileSchema, decodeBinarySchema } from "kiwi-schema";
import { normaliseFigma } from "@/lib/server/design-extract";
import type { DesignData } from "@/lib/validation/design";

/* eslint-disable @typescript-eslint/no-explicit-any -- the .fig contents are untrusted; every field is checked as it is read */
const MAX_CANVAS = 300 * 1024 * 1024; // decompressed layer data cap (zip-bomb guard)
const MAX_FRAMES = 40;
const SKIP_PAGE = /^(internal only canvas|bin|\d*\s*bin|draft|archive|cover|style ?guide)/i;
const WEIGHTS: [RegExp, number][] = [[/thin|hairline/i, 100], [/extra ?light|ultra ?light/i, 200], [/light/i, 300], [/semi ?bold|demi/i, 600], [/extra ?bold|ultra ?bold|heavy/i, 800], [/black/i, 900], [/bold/i, 700], [/medium/i, 500]];
const weightOf = (style: unknown) => (typeof style === "string" ? WEIGHTS.find(([r]) => r.test(style))?.[1] ?? 400 : null);
const TYPE_MAP: Record<string, string> = { ROUNDED_RECTANGLE: "RECTANGLE", REGULAR_POLYGON: "POLYGON", SYMBOL: "COMPONENT", VARIABLE_SET: "SKIP", VARIABLE: "SKIP" };
const LEAF = new Set(["VECTOR", "BOOLEAN_OPERATION", "STAR", "POLYGON", "REGULAR_POLYGON", "LINE", "ELLIPSE", "BRUSH"]);

export class FigError extends Error {}

const inflate = (c: Uint8Array) => {
  const z = c[0] === 0x28 && c[1] === 0xb5 && c[2] === 0x2f && c[3] === 0xfd;
  try { return z ? zlib.zstdDecompressSync(c, { maxOutputLength: MAX_CANVAS }) : zlib.inflateRawSync(c, { maxOutputLength: MAX_CANVAS }); }
  catch { throw new FigError("fig_corrupt"); }
};

export function readFig(zip: Uint8Array) {
  const images = new Set<string>();
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(zip, { filter: (f) => { if (f.name.startsWith("images/") && f.name.length > 7) images.add(f.name.slice(7)); return (f.name === "canvas.fig" && f.originalSize <= MAX_CANVAS) || f.name === "meta.json"; } });
  } catch { throw new FigError("fig_not_a_fig"); }
  const canvas = files["canvas.fig"];
  if (!canvas) throw new FigError("fig_no_canvas");
  const b = Buffer.from(canvas.buffer, canvas.byteOffset, canvas.byteLength);
  if (b.subarray(0, 8).toString() !== "fig-kiwi") throw new FigError("fig_not_a_fig");
  const chunks: Buffer[] = [];
  for (let p = 12; p + 4 <= b.length && chunks.length < 8;) { const n = b.readUInt32LE(p); p += 4; if (p + n > b.length) throw new FigError("fig_corrupt"); chunks.push(b.subarray(p, p + n)); p += n; }
  if (chunks.length < 2) throw new FigError("fig_corrupt");
  let msg: any;
  try { msg = compileSchema(decodeBinarySchema(inflate(chunks[0]))).decodeMessage(inflate(chunks[1])); }
  catch (e) { throw e instanceof FigError ? e : new FigError("fig_unsupported"); }
  let meta: any = {};
  try { meta = JSON.parse(Buffer.from(files["meta.json"] ?? "{}").toString()); } catch { /* optional */ }
  return { nodes: (Array.isArray(msg.nodeChanges) ? msg.nodeChanges : []) as any[], meta, images };
}

const key = (g: any) => (g ? `${g.sessionID}:${g.localID}` : "");
const hex = (b: Uint8Array | string | undefined) => (typeof b === "string" ? b : b ? Buffer.from(b).toString("hex") : null);
const paint = (p: any) => {
  if (p.type === "IMAGE") return { type: "IMAGE", visible: p.visible, imageRef: hex(p.image?.hash) };
  if (p.type === "SOLID") return { type: "SOLID", visible: p.visible, color: p.color, opacity: p.opacity };
  return { type: p.type, visible: p.visible }; // gradients etc: kept as a type only
};
const paints = (a: any) => (Array.isArray(a) ? a.map(paint) : undefined);

/** Converts a kiwi node to the shape Figma's REST API uses, so normaliseFigma serves both inputs. */
function toApi(n: any, kids: Map<string, any[]>, ox: number, oy: number, depth: number): any {
  const x = ox + (n.transform?.m02 ?? 0), y = oy + (n.transform?.m12 ?? 0);
  const type = TYPE_MAP[n.type] ?? n.type;
  const out: any = {
    id: key(n.guid), name: n.name, type, visible: n.visible !== false,
    absoluteBoundingBox: { x, y, width: n.size?.x ?? 0, height: n.size?.y ?? 0 },
    fills: paints(n.fillPaints), strokes: paints(n.strokePaints),
  };
  if (typeof n.cornerRadius === "number") out.cornerRadius = n.cornerRadius;
  if (typeof n.strokeWeight === "number") out.strokeWeight = n.strokeWeight;
  if (n.stackMode && n.stackMode !== "NONE") {
    Object.assign(out, { primaryAxisAlignItems: n.stackPrimaryAlignItems, counterAxisAlignItems: n.stackCounterAlignItems, layoutMode: n.stackMode, itemSpacing: n.stackSpacing, paddingLeft: n.stackHorizontalPadding, paddingTop: n.stackVerticalPadding, paddingRight: n.stackPaddingRight ?? n.stackHorizontalPadding, paddingBottom: n.stackPaddingBottom ?? n.stackVerticalPadding });
  }
  if (type === "TEXT") {
    const lh = n.lineHeight, ls = n.letterSpacing;
    out.characters = n.textData?.characters ?? "";
    out.style = {
      fontFamily: n.fontName?.family, fontSize: n.fontSize, fontWeight: weightOf(n.fontName?.style), textAlignHorizontal: n.textAlignHorizontal,
      lineHeightPx: lh?.units === "PIXELS" ? lh.value : lh?.units === "PERCENT" && n.fontSize ? (lh.value / 100) * n.fontSize : undefined,
      letterSpacing: ls?.units === "PIXELS" ? ls.value : ls?.units === "PERCENT" && n.fontSize ? (ls.value / 100) * n.fontSize : undefined,
    };
    const ids: number[] | undefined = n.textData?.characterStyleIDs, table: any[] | undefined = n.textData?.styleOverrideTable;
    if (ids?.some((v) => v) && table) {
      out.characterStyleOverrides = ids;
      out.styleOverrideTable = Object.fromEntries(table.map((s) => [s.styleID, { fills: paints(s.fillPaints), fontFamily: s.fontName?.family, fontWeight: weightOf(s.fontName?.style), fontSize: s.fontSize }]));
    }
  }
  if (!LEAF.has(n.type) && depth < 60) {
    out.children = (kids.get(key(n.guid)) ?? []).map((c) => toApi(c, kids, x, y, depth + 1)).filter((c) => c.type !== "SKIP");
  }
  return out;
}

export function extractFromFig(zip: Uint8Array, opts: { fileName: string; now?: Date }): DesignData {
  const { nodes, meta, images } = readFig(zip);
  const kids = new Map<string, any[]>();
  for (const n of nodes) { const p = key(n.parentIndex?.guid); if (p) (kids.get(p) ?? kids.set(p, []).get(p)!).push(n); }
  for (const l of kids.values()) l.sort((a, b) => (a.parentIndex.position < b.parentIndex.position ? -1 : a.parentIndex.position > b.parentIndex.position ? 1 : 0));

  const doc = nodes.find((n) => n.type === "DOCUMENT");
  if (!doc) throw new FigError("fig_unsupported");
  const skipped: string[] = [], frames: any[] = [];
  for (const page of kids.get(key(doc.guid)) ?? []) {
    if (page.type !== "CANVAS") continue;
    if (SKIP_PAGE.test(page.name ?? "") || page.internalOnly) { skipped.push(page.name); continue; }
    for (const c of kids.get(key(page.guid)) ?? []) {
      if (c.visible === false) continue;
      if (c.type === "FRAME") frames.push(c);
      else if (c.type === "SECTION") for (const f of kids.get(key(c.guid)) ?? []) if (f.type === "FRAME" && f.visible !== false) frames.push(f);
    }
  }
  if (!frames.length) throw new FigError("fig_no_frames");
  const used = frames.slice(0, MAX_FRAMES);
  const d = normaliseFigma(used.map((f) => toApi(f, kids, 0, 0, 0)), { fileKey: "local-fig", fileName: meta.file_name ?? opts.fileName, url: null, sourceType: "fig_file", now: opts.now });
  const unc = (code: string, message: string) => d.uncertainties.push({ code, message, nodeId: null });
  if (frames.length > used.length) unc("frames_capped", `The file has ${frames.length} top-level frames; only the first ${MAX_FRAMES} were read`);
  if (skipped.length) unc("pages_skipped", `Skipped pages that are not page designs: ${skipped.join(", ")}`);
  unc("colour_check_pending", "Colours come straight from the .fig layers. The check against colour styles and the thumbnail (to catch leftover colours from another brand) is not done yet");
  if (!images.size) unc("images_not_included", "This .fig was uploaded without its images (large files are slimmed to design data). Image files must come from Figma or a re-upload");
  else d.assets.forEach((a) => { if (a.kind === "image" && a.imageRef && !images.has(a.imageRef)) unc("image_missing", `Image ${a.imageRef.slice(0, 8)} used by "${a.name}" is not inside the file`); });
  return d;
}

/** Image files inside a .fig (named by hash). A slimmed upload has none; the caller then reports them missing. */
export function readFigImages(zip: Uint8Array, refs: Set<string>): Map<string, Uint8Array> {
  const out = new Map<string, Uint8Array>();
  try {
    const files = unzipSync(zip, { filter: (f) => f.name.startsWith("images/") && refs.has(f.name.slice(7)) && f.originalSize <= 20 * 1024 * 1024 });
    for (const [name, bytes] of Object.entries(files)) out.set(name.slice(7), bytes);
  } catch { /* not readable: no images */ }
  return out;
}
