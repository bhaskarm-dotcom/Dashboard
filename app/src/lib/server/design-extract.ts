import type { DesignData, TreeNode } from "@/lib/validation/design";

/* eslint-disable @typescript-eslint/no-explicit-any -- Figma JSON is untrusted; every field is type-checked below */
const MAX_NODES = 60_000;
const MAX_TREE_NODES = 30_000; // emitted layers across the whole design; vectors inside icons are merged first
const MAX_VECTOR_ASSETS = 300; // icon libraries can hold tens of thousands of vector pieces
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const hex = (c: any, opacity = 1): string | null => {
  if (![c?.r, c?.g, c?.b].every((n) => typeof n === "number")) return null;
  const h = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 255).toString(16).padStart(2, "0");
  const a = (num(c.a) ?? 1) * opacity;
  return `#${h(c.r)}${h(c.g)}${h(c.b)}`.toUpperCase() + (a < 0.995 ? h(a).toUpperCase() : "");
};
const solid = (fills: any): { hex: string; bound: boolean }[] =>
  (Array.isArray(fills) ? fills : []).filter((f) => f?.type === "SOLID" && f.visible !== false)
    .flatMap((f) => { const x = hex(f.color, num(f.opacity) ?? 1); return x ? [{ hex: x, bound: !!f.boundVariables?.color }] : []; });
const box = (n: any) => ({ x: num(n?.absoluteBoundingBox?.x) ?? 0, y: num(n?.absoluteBoundingBox?.y) ?? 0, w: num(n?.absoluteBoundingBox?.width) ?? 0, h: num(n?.absoluteBoundingBox?.height) ?? 0 });
const VECTORISH = new Set(["VECTOR", "BOOLEAN_OPERATION", "STAR", "POLYGON", "LINE", "ELLIPSE"]);
const r1 = (v: number) => Math.round(v * 10) / 10;
const rbox = (n: any) => { const b = box(n); return { x: r1(b.x), y: r1(b.y), w: r1(b.w), h: r1(b.h) }; };
const union = (a: TreeNode["box"], b: TreeNode["box"]) => { const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y); return { x, y, w: r1(Math.max(a.x + a.w, b.x + b.w) - x), h: r1(Math.max(a.y + a.h, b.y + b.h) - y) }; };
const align = (v: unknown) => (typeof v === "string" ? (/SPACE/.test(v) ? "SPACE_BETWEEN" : v) : null);

/** Layer tree of one section. Icons (frames holding only vector shapes) collapse to one leaf; empty, unfilled layers are dropped. */
function treeOf(n: any, left: { n: number }, counts: { gradient: number; video: number }): TreeNode | null {
  if (!n || n.visible === false || left.n <= 0) return null;
  const id = String(n.id), name = String(n.name ?? ""), b = rbox(n);
  if (VECTORISH.has(n.type)) return { id, kind: "vector", name, box: b, fills: solid(n.fills).map((c) => c.hex) };
  left.n--;
  if (n.type === "TEXT") return { id, kind: "text", name, box: b, fills: solid(n.fills).map((c) => c.hex) };
  for (const f of Array.isArray(n.fills) ? n.fills : []) { if (f?.visible === false) continue; if (typeof f?.type === "string" && f.type.startsWith("GRADIENT")) counts.gradient++; if (f?.type === "VIDEO") counts.video++; }
  let kids = (Array.isArray(n.children) ? n.children : []).map((c: any) => treeOf(c, left, counts)).filter(Boolean) as TreeNode[];
  const fills = solid(n.fills).map((c) => c.hex), strokeColor = solid(n.strokes)[0]?.hex, weight = num(n.strokeWeight) ?? 0;
  const image = (Array.isArray(n.fills) ? n.fills : []).some((f: any) => f?.type === "IMAGE" && f.visible !== false);
  if (kids.length > 1 && kids.every((k) => k.kind === "vector")) kids = [{ ...kids[0], id: kids[0].id, name, box: kids.map((k) => k.box).reduce(union), fills: [] }];
  if (kids.length === 1 && kids[0].kind === "vector" && !fills.length && !strokeColor && !image) return { ...kids[0], name, box: b };
  const node: TreeNode = { id, kind: "frame", name, box: b, fills };
  if (n.layoutMode === "HORIZONTAL" || n.layoutMode === "VERTICAL") {
    const pad = [n.paddingTop, n.paddingRight, n.paddingBottom, n.paddingLeft];
    node.layout = { mode: n.layoutMode, gap: num(n.itemSpacing), padding: pad.every((v) => num(v) !== null) ? (pad as [number, number, number, number]) : null, primary: align(n.primaryAxisAlignItems), counter: align(n.counterAxisAlignItems) };
  }
  const radius = num(n.cornerRadius); if (radius) node.radius = radius;
  if (strokeColor && weight > 0) node.stroke = { color: strokeColor, weight };
  if (image) { if (kids.length) node.bgImage = id; else return { ...node, kind: "image" }; }
  if (!kids.length) return fills.length || node.stroke ? { ...node, kind: "rect" } : null;
  node.children = kids;
  return node;
}

/** Frame width decides the breakpoint (Elementor: mobile <=767, tablet <=1024). */
export const breakpointOf = (w: number): "desktop" | "tablet" | "mobile" => (w <= 480 ? "mobile" : w <= 1024 ? "tablet" : "desktop");
const baseName = (s: string) => s.toLowerCase().replace(/\b(mobile|tablet|desktop|ipad|iphone|phone|\d{3,4}\s*(px)?)\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();
/** "State=Hover, Size=L" -> { State: "Hover", Size: "L" }; null when the name is not a variant name. */
const variantProps = (name: string): Record<string, string> | null => {
  const parts = name.split(",").map((p) => p.split("=").map((x) => x.trim()));
  return parts.length && parts.every((p) => p.length === 2 && p[0] && p[1]) ? Object.fromEntries(parts) : null;
};
const STATE_KEY = /^(state|status|hover|interaction|variant)$/i;
const bump = <K>(m: Map<K, number>, k: K) => m.set(k, (m.get(k) ?? 0) + 1);

/** Contiguous character ranges whose style differs from the layer's base style (accent words, bold tails). */
function runs(n: any, addColors: (f: any) => void) {
  const o: unknown = n.characterStyleOverrides, table = n.styleOverrideTable ?? {};
  if (!Array.isArray(o) || !o.some((v) => v)) return [];
  const out: DesignData["text"][number]["runs"] = [];
  let start = 0;
  for (let i = 1; i <= o.length; i++) {
    if (i < o.length && o[i] === o[start]) continue;
    const s = table[String(o[start])];
    if (o[start] && s) addColors(s.fills);
    if (o[start] && s) out.push({ start, end: i, color: solid(s.fills)[0]?.hex ?? null, font: s.fontFamily ?? null, size: num(s.fontSize), weight: num(s.fontWeight) });
    start = i;
  }
  return out;
}

/**
 * Pure: turns the `nodes[*].document` roots of a Figma API response into design-data/v1.
 * A top-level FRAME is a page; its direct children are sections.
 */
export function normaliseFigma(roots: any[], meta: { fileKey: string; fileName: string | null; url: string | null; sourceType?: "figma_api" | "fig_file"; now?: Date }): DesignData {
  const d: DesignData = {
    schema: "design-data/v1",
    meta: { fileKey: meta.fileKey, fileName: meta.fileName, extractedAt: (meta.now ?? new Date()).toISOString(), truncated: false },
    source: { type: meta.sourceType ?? "figma_api", url: meta.url },
    pages: [], sections: [], text: [], typography: [], colors: [], spacing: [], assets: [], states: [], uncertainties: [],
  };
  const unc = (code: string, message: string, nodeId: string | null) => d.uncertainties.push({ code, message, nodeId });
  const typo = new Map<string, number>(), col = new Map<string, { n: number; bound: boolean }>(), sp = new Map<number, number>();
  let seen = 0, vectors = 0;
  const treeBudget = { n: MAX_TREE_NODES }, treeCounts = { gradient: 0, video: 0 };
  const noLayout: string[] = [];

  const addColors = (fills: any) => solid(fills).forEach((c) => { const e = col.get(c.hex) ?? { n: 0, bound: false }; e.n++; e.bound ||= c.bound; col.set(c.hex, e); });

  function walk(n: any, sectionId: string, sec: DesignData["sections"][number] | null, parent?: any) {
    if (!n || n.visible === false) return;
    const leaf = n.type === "VECTOR" || n.type === "BOOLEAN_OPERATION" || n.type === "STAR" || n.type === "POLYGON" || n.type === "LINE" || n.type === "ELLIPSE";
    if (!leaf && ++seen > MAX_NODES) { d.meta.truncated = true; return; }
    if (sec) sec.nodeCount++;
    addColors(n.fills); addColors(n.strokes);
    for (const k of ["itemSpacing", "paddingLeft", "paddingRight", "paddingTop", "paddingBottom"]) { const v = num(n[k]); if (v) bump(sp, v); }
    if (n.type === "TEXT" && typeof n.characters === "string") {
      const s = n.style ?? {}, color = solid(n.fills)[0]?.hex ?? null;
      d.text.push({
        id: n.id, sectionId, name: String(n.name ?? ""), characters: n.characters,
        style: { font: s.fontFamily ?? null, size: num(s.fontSize), weight: num(s.fontWeight), lineHeight: num(s.lineHeightPx), letterSpacing: num(s.letterSpacing), align: s.textAlignHorizontal ?? null, color },
      runs: runs(n, addColors) });
      if (s.fontFamily && num(s.fontSize) && num(s.fontWeight)) bump(typo, `${s.fontFamily}|${s.fontSize}|${s.fontWeight}`);
    }
    const imageFill = (Array.isArray(n.fills) ? n.fills : []).find((f: any) => f?.type === "IMAGE" && f.visible !== false);
    if (imageFill) d.assets.push({ id: n.id, sectionId, name: String(n.name ?? ""), kind: "image", imageRef: imageFill.imageRef ?? null, box: box(n) });
    else if (n.type === "VECTOR" || n.type === "BOOLEAN_OPERATION" || n.type === "STAR" || n.type === "POLYGON") { if (++vectors <= MAX_VECTOR_ASSETS) d.assets.push({ id: n.id, sectionId, name: String(n.name ?? ""), kind: "vector", imageRef: null, box: box(n) }); }
    if (n.type === "COMPONENT" && parent?.type === "COMPONENT_SET") {
      const props = variantProps(String(n.name ?? ""));
      const key = props && Object.keys(props).find((k) => STATE_KEY.test(k));
      if (props && key) d.states.push({ id: String(n.id), sectionId, component: String(parent.name ?? ""), state: props[key].toLowerCase(), props });
    }
    for (const c of Array.isArray(n.children) ? n.children : []) walk(c, sectionId, sec, n);
  }

  for (const r of roots) {
    if (!r) continue;
    const pbox = box(r);
    const page: DesignData["pages"][number] = { id: String(r.id), name: String(r.name ?? ""), box: pbox, sectionIds: [], breakpoint: breakpointOf(pbox.w) };
    d.pages.push(page);
    const kids = Array.isArray(r.children) ? r.children.filter((c: any) => c?.visible !== false) : [];
    if (!kids.length) unc("empty_page", `Frame "${page.name}" has no visible layers`, page.id);
    addColors(r.fills);
    for (const k of kids) {
      const sec: DesignData["sections"][number] = {
        id: String(k.id), pageId: page.id, name: String(k.name ?? ""), type: String(k.type ?? "UNKNOWN"), box: box(k),
        layout: {
          mode: k.layoutMode && k.layoutMode !== "NONE" ? k.layoutMode : null, gap: num(k.itemSpacing),
          padding: [k.paddingTop, k.paddingRight, k.paddingBottom, k.paddingLeft].every((v) => num(v) !== null) ? [k.paddingTop, k.paddingRight, k.paddingBottom, k.paddingLeft] : null,
        },
        fills: solid(k.fills).map((c) => c.hex), nodeCount: 0,
      };
      if (!sec.layout.mode) noLayout.push(sec.name);
      page.sectionIds.push(sec.id); d.sections.push(sec);
      walk(k, sec.id, sec);
      const tree = treeOf(k, treeBudget, treeCounts); if (tree) sec.tree = tree;
    }
  }

  // Pair each tablet/mobile frame with the desktop frame of the same base name.
  const desktops = new Map(d.pages.filter((p) => p.breakpoint === "desktop").map((p) => [baseName(p.name), p.id]));
  for (const p of d.pages) if (p.breakpoint !== "desktop") p.variantOf = desktops.get(baseName(p.name)) ?? null;
  const orphans = d.pages.filter((p) => p.breakpoint !== "desktop" && !p.variantOf).map((p) => p.name);
  if (orphans.length) unc("responsive_unpaired", `${orphans.length} tablet/mobile frame(s) have no desktop frame with a matching name: ${orphans.slice(0, 5).map((x) => `"${x}"`).join(", ")}`, null);
  if (d.pages.length > 0 && d.pages.every((p) => p.breakpoint === "desktop")) unc("no_responsive_frames", "Only desktop frames were found; tablet and mobile will use Elementor defaults unless you supply frames", null);

  d.typography = [...typo].map(([k, count]) => { const [font, size, weight] = k.split("|"); return { font, size: +size, weight: +weight, count }; }).sort((a, b) => b.count - a.count);
  d.colors = [...col].map(([hexv, e]) => ({ hex: hexv, count: e.n, verified: !e.bound })).sort((a, b) => b.count - a.count);
  d.spacing = [...sp].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count);
  if (noLayout.length) unc("no_auto_layout", `${noLayout.length} section(s) have no auto layout, so their spacing is read from absolute positions (e.g. ${noLayout.slice(0, 5).map((x) => `"${x}"`).join(", ")})`, null);
  if (vectors > MAX_VECTOR_ASSETS) unc("vectors_capped", `${vectors} vector shapes found; only the first ${MAX_VECTOR_ASSETS} are listed`, null);
  const unverified = d.colors.filter((c) => !c.verified);
  if (unverified.length) unc("colour_bound_to_variable", `${unverified.length} colour(s) come from Figma variables and could be leftovers from another brand; confirm with the user: ${unverified.slice(0, 6).map((c) => c.hex).join(", ")}`, null);
  if (d.assets.some((a) => a.kind === "image")) unc("assets_not_downloaded", "Image files are listed but not downloaded yet", null);
  if (!d.states.length) unc("no_states", "No hover/state variants (component sets with a State property) were found in the extracted frames; animations are not extracted", null);
  if (treeBudget.n <= 0) { d.meta.truncated = true; unc("tree_truncated", `The layer tree was cut at ${MAX_TREE_NODES} layers; later sections have no layout detail`, null); }
  if (treeCounts.gradient) unc("gradients_not_mapped", `${treeCounts.gradient} gradient fill(s) are not mapped yet and will be left plain`, null);
  if (treeCounts.video) unc("video_not_mapped", `${treeCounts.video} video fill(s) are not supported`, null);
  if (d.meta.truncated) unc("truncated", `Stopped after ${MAX_NODES} layers; the design is larger`, null);
  if (!d.text.length) unc("no_text", "No text layers found", null);
  return d;
}

export function parseFigmaUrl(url: string): { fileKey: string; nodeId: string | null } | null {
  try {
    const u = new URL(url);
    const m = /^\/(?:design|file)\/([A-Za-z0-9]+)/.exec(u.pathname);
    if (!m || !/(^|\.)figma\.com$/.test(u.hostname)) return null;
    return { fileKey: m[1], nodeId: u.searchParams.get("node-id")?.replace(/-/g, ":") ?? null };
  } catch { return null; }
}

/** Fetches the frame in the URL (or, without node-id, the first 10 top-level frames) and normalises it. Errors carry a safe code. */
export async function extractFromFigma(url: string, token: string, f: typeof fetch = fetch): Promise<DesignData> {
  const ref = parseFigmaUrl(url);
  if (!ref) throw new Error("bad_figma_url");
  const get = async (path: string) => {
    let res: Response;
    try { res = await f(`https://api.figma.com/v1/files/${ref.fileKey}${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(90_000) }); }
    catch { throw new Error("figma_unreachable"); }
    if (res.status === 401) throw new Error("figma_token_rejected");
    if (res.status === 403) throw new Error("figma_no_access");
    if (res.status === 404) throw new Error("figma_not_found");
    if (res.status === 429) throw new Error("figma_rate_limited");
    if (!res.ok) throw new Error(`figma_${res.status}`);
    return res.json() as Promise<any>;
  };
  let ids = ref.nodeId ? [ref.nodeId] : [];
  let name: string | null = null;
  if (!ids.length) {
    const file = await get("?depth=2");
    name = file?.name ?? null;
    ids = (file?.document?.children ?? []).flatMap((p: any) => (p.children ?? []).filter((c: any) => c.type === "FRAME").map((c: any) => c.id)).slice(0, 10);
    if (!ids.length) throw new Error("no_frames");
  }
  const body = await get(`/nodes?ids=${ids.map(encodeURIComponent).join(",")}`);
  name ??= body?.name ?? null;
  const roots = Object.values(body?.nodes ?? {}).map((n: any) => n?.document).filter(Boolean);
  if (!roots.length) throw new Error("node_not_found");
  return normaliseFigma(roots, { fileKey: ref.fileKey, fileName: name, url });
}

export function summarise(d: DesignData) {
  return {
    extractedAt: d.meta.extractedAt, truncated: d.meta.truncated, pages: d.pages.length, sections: d.sections.length, text: d.text.length,
    images: d.assets.filter((a) => a.kind === "image").length, colors: d.colors.length, fonts: [...new Set(d.typography.map((t) => t.font))],
    uncertainties: d.uncertainties.length,
  };
}
