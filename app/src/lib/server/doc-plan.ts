import type { DesignData, TreeNode } from "@/lib/validation/design";

// Widget mapping v1. Figma pages here are mostly absolutely positioned, so layout is inferred from geometry:
// 1. a rectangle/frame/image that visually contains other layers becomes their container (card, band, hero);
// 2. siblings are split recursively along the widest empty gap (XY-cut) into rows and columns;
// 3. auto-layout frames keep their own direction, gap and padding.
// Images, icons and videos are not placed yet: a sized placeholder container keeps the space.
type Setting = string | number | boolean | { [k: string]: Setting };
export type El = { id: string; elType: "container" | "widget"; widgetType?: "heading" | "text-editor" | "button"; settings: Record<string, Setting>; elements: El[] };
type Band = { name: string; box: Box; text: string };
export type Doc = { kind: "header" | "footer" | "page"; key: string; title: string; elements: El[]; summary: { sections: number; texts: number }; notes: string[] };

type Box = TreeNode["box"];
type It = { n: TreeNode; kids: It[] };
type Group = { dir: "row" | "column"; parts: (Group | It)[]; gap: number; box: Box };
const isGroup = (x: Group | It): x is Group => "parts" in x;

const MAX_ITEMS = 3000, MAX_DEPTH = 10, Y_OVERLAP = 8;
const LEGAL = /©|copyright|all rights reserved|privacy|terms|disclosure|disclaimer|form crs/i, HEADER_NAME = /^(site[\s_-]*)?(header|navbar|nav|navigation|top[\s_-]*bar)\b/i, FOOTER_NAME = /\bfooter\b/i;
const fnv = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0).toString(16).padStart(8, "0"); };
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r?\n/g, "<br>");
const px = (n: number | null | undefined, max = 2000) => (typeof n === "number" && Number.isFinite(n) ? Math.round(Math.min(max, Math.max(0, n)) * 10) / 10 : 0);
const opaque = (h?: string | null) => (h && /^#[0-9A-F]{6}$/i.test(h) ? h.toUpperCase() : null);
const fillOf = (h?: string | null) => (h && /^#[0-9A-F]{6}([0-9A-F]{2})?$/i.test(h) ? h.toUpperCase() : null);
const safeKey = (s: string) => s.replace(/[^A-Za-z0-9:_-]/g, "-").slice(0, 70);
const area = (b: Box) => b.w * b.h, right = (b: Box) => b.x + b.w, bottom = (b: Box) => b.y + b.h;
const inside = (a: Box, b: Box) => a.x >= b.x - 2 && a.y >= b.y - 2 && right(a) <= right(b) + 2 && bottom(a) <= bottom(b) + 2;
const hull = (bs: Box[]): Box => { const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y)); return { x, y, w: Math.max(...bs.map(right)) - x, h: Math.max(...bs.map(bottom)) - y }; };
const boxOf = (g: Group | It) => (isGroup(g) ? g.box : g.n.box);
const px4 = (t: number, r: number, b: number, l: number) => ({ unit: "px", top: String(px(t)), right: String(px(r)), bottom: String(px(b)), left: String(px(l)), isLinked: false });

/** Splits boxes into groups along the largest empty gap on one axis; null when the boxes overlap on that axis everywhere. */
function split(items: (Group | It)[], axis: "x" | "y"): { parts: (Group | It)[][]; gap: number; avg: number } | null {
  const lo = (b: Box) => (axis === "y" ? b.y : b.x), hi = (b: Box) => (axis === "y" ? bottom(b) : right(b));
  const s = [...items].sort((a, b) => lo(boxOf(a)) - lo(boxOf(b)) || (axis === "y" ? boxOf(a).x - boxOf(b).x : boxOf(a).y - boxOf(b).y));
  const parts: (Group | It)[][] = [[s[0]]], gaps: number[] = [];
  let edge = hi(boxOf(s[0]));
  for (const it of s.slice(1)) {
    const b = boxOf(it);
    // Stacked bands often overlap by a few pixels, so vertical cuts tolerate a small overlap; side-by-side boxes may touch.
    if (lo(b) - edge >= (axis === "y" ? -Y_OVERLAP : -1)) { gaps.push(Math.max(0, lo(b) - edge)); parts.push([it]); } else parts[parts.length - 1].push(it);
    edge = Math.max(edge, hi(b));
  }
  return gaps.length ? { parts, gap: Math.max(...gaps), avg: gaps.reduce((a, b) => a + b, 0) / gaps.length } : null;
}

function cut(items: (Group | It)[], depth = 0): Group | It {
  if (items.length === 1) return items[0];
  const y = split(items, "y"), x = split(items, "x");
  const pick = y && (!x || y.gap >= x.gap) ? { s: y, dir: "column" as const } : x ? { s: x, dir: "row" as const } : null;
  if (!pick || depth > MAX_DEPTH) { // layers that overlap on both axes (e.g. cards overlapping a hero): rows by shared height, stacked top to bottom
    const sorted = [...items].sort((a, b) => boxOf(a).y - boxOf(b).y || boxOf(a).x - boxOf(b).x), rows: (Group | It)[][] = [];
    for (const it of sorted) {
      const b = boxOf(it), seed = rows.length ? boxOf(rows[rows.length - 1][0]) : null;
      const shared = seed ? Math.min(bottom(b), bottom(seed)) - Math.max(b.y, seed.y) : 0;
      if (seed && shared / Math.max(b.h, seed.h, 1) >= 0.5) rows[rows.length - 1].push(it); else rows.push([it]);
    }
    const made: (Group | It)[] = rows.map((r) => {
      if (r.length === 1) return r[0];
      const row = [...r].sort((a, b) => boxOf(a).x - boxOf(b).x);
      return { dir: "row", parts: row, gap: Math.max(0, (hull(row.map(boxOf)).w - row.reduce((a, c) => a + boxOf(c).w, 0)) / Math.max(1, row.length - 1)), box: hull(row.map(boxOf)) } as Group;
    });
    return made.length === 1 ? made[0] : { dir: "column", parts: made, gap: 0, box: hull(made.map(boxOf)) };
  }
  const parts = pick.s.parts.map((p) => cut(p, depth + 1));
  return { dir: pick.dir, parts, gap: pick.s.avg, box: hull(parts.map(boxOf)) };
}

/** Moves each layer into the smallest rectangle/frame/image below it (earlier in z-order) that fully contains it. */
function nest(items: It[]): It[] {
  const seen = new Set<string>();
  const list = items.filter((i) => { const k = `${i.n.kind}|${i.n.name}|${i.n.box.x}|${i.n.box.y}|${i.n.box.w}|${i.n.box.h}`; return seen.has(k) ? false : (seen.add(k), true); }); // stacked duplicates
  const holders = list.filter((i) => i.n.kind !== "text" && i.n.kind !== "vector" && area(i.n.box) >= 400).sort((a, b) => area(a.n.box) - area(b.n.box));
  const moved = new Set<It>();
  for (const c of list) {
    const at = list.indexOf(c);
    const h = holders.find((r) => r !== c && list.indexOf(r) < at && area(r.n.box) > area(c.n.box) && inside(c.n.box, r.n.box));
    if (h) { h.kids.push(c); moved.add(c); }
  }
  return list.filter((i) => !moved.has(i));
}

export function planDocuments(d: DesignData): Doc[] {
  if (!d.sections.some((s) => s.tree)) return [];
  const textById = new Map(d.text.map((t) => [t.id, t]));
  const desktop = d.pages.filter((p) => (p.breakpoint ?? "desktop") === "desktop");

  const build = (kind: Doc["kind"], key: string, title: string, region: Box, roots: TreeNode[]): { doc: Doc; bands: Band[] } => {
    let n = 0, headings = 0, images = 0, icons = 0, flattened = 0, texts = 0, skipped = 0, buttons = 0;
    const id = () => (n++).toString(16).padStart(3, "0") + fnv(key).slice(0, 4);
    const typo = (s: Record<string, Setting>, st: NonNullable<ReturnType<typeof textById.get>>["style"]) => {
      if (st.font) { s.typography_typography = "custom"; s.typography_font_family = st.font; }
      if (st.size) s.typography_font_size = { unit: "px", size: px(st.size, 400) };
      if (st.weight) s.typography_font_weight = String(st.weight);
      if (st.lineHeight) s.typography_line_height = { unit: "px", size: px(st.lineHeight, 400) };
      if (st.letterSpacing) s.typography_letter_spacing = { unit: "px", size: Math.max(-20, Math.min(50, st.letterSpacing)) };
    };
    const widget = (it: It): El | null => {
      const t = textById.get(it.n.id);
      if (!t || !t.characters.trim()) return null;
      texts++; if (t.runs.length) flattened++;
      const st = t.style, big = (st.size ?? 0) >= 28, color = opaque(st.color), text = esc(t.characters.trim()), s: Record<string, Setting> = {};
      typo(s, st);
      if (st.align && /^(LEFT|CENTER|RIGHT)$/.test(st.align)) s.align = st.align.toLowerCase();
      const single = it.n.box.h <= (st.lineHeight ?? (st.size ?? 16) * 1.3) * 1.6; // one line: let it size to its text, since site fonts differ from the design
      if (!single) { s._element_width = "initial"; s._element_custom_width = { unit: "px", size: px(it.n.box.w, 2000) }; } else s._flex_size = "none";
      if (big) { if (color) s.title_color = color; s.title = text; s.header_size = headings++ === 0 && (st.size ?? 0) >= 40 ? "h1" : (st.size ?? 0) >= 36 ? "h2" : "h3"; }
      else { if (color) s.text_color = color; s.editor = `<p>${text}</p>`; }
      return { id: id(), elType: "widget", widgetType: big ? "heading" : "text-editor", settings: s, elements: [] };
    };
    const button = (it: It): El | null => {
      const { n: f } = it, label = it.kids.length === 0 ? f.children?.filter((c) => c.kind === "text") : null;
      if (f.kind !== "frame" || !label || label.length !== 1 || (f.children?.length ?? 0) > 3 || f.box.h > 90 || f.box.w > 420 || !(f.fills.length || f.stroke)) return null;
      const t = textById.get(label[0].id);
      if (!t || !t.characters.trim()) return null;
      buttons++; texts++;
      const s: Record<string, Setting> = { text: t.characters.trim().replace(/\s+/g, " "), _flex_size: "none" }, fill = fillOf(f.fills[0]), col = opaque(t.style.color), pad = f.layout?.padding;
      typo(s, t.style);
      if (fill) s.background_color = fill;
      if (col) s.button_text_color = col;
      if (f.radius) s.border_radius = { unit: "px", top: String(px(f.radius)), right: String(px(f.radius)), bottom: String(px(f.radius)), left: String(px(f.radius)), isLinked: true };
      if (pad) s.text_padding = px4(...pad);
      if (f.stroke) { s.border_border = "solid"; s.border_width = px4(f.stroke.weight, f.stroke.weight, f.stroke.weight, f.stroke.weight); s.border_color = f.stroke.color; }
      return { id: id(), elType: "widget", widgetType: "button", settings: s, elements: [] };
    };
    const placeholder = (it: It): El => {
      const { n: f } = it; if (f.kind === "image") images++; else icons++;
      return { id: id(), elType: "container", settings: { _title: `${f.kind === "image" ? "Image" : "Icon"} placeholder: ${f.name}`.slice(0, 100), content_width: "full", width: { unit: "px", size: px(f.box.w) }, min_height: { unit: "px", size: px(f.box.h) } }, elements: [] };
    };
    const align = (g: Group) => {
      const bs = g.parts.map(boxOf);
      if (g.dir === "column") {
        const cx = g.box.x + g.box.w / 2;
        return bs.every((b) => Math.abs(b.x + b.w / 2 - cx) <= 6) ? "center" : bs.every((b) => Math.abs(right(b) - right(g.box)) <= 3) ? "flex-end" : "flex-start";
      }
      const cy = g.box.y + g.box.h / 2;
      return bs.every((b) => Math.abs(b.y + b.h / 2 - cy) <= 4) ? "center" : "flex-start";
    };
    const justify = (g: Group, inner: Box) => {
      if (g.dir !== "row" || g.parts.length < 2 || g.box.w < inner.w * 0.9) return "flex-start";
      const bs = g.parts.map(boxOf).sort((a, b) => a.x - b.x), gaps = bs.slice(1).map((b, i) => b.x - right(bs[i]));
      return Math.max(...gaps) - Math.min(...gaps) > 8 ? "space-between" : "flex-start";
    };
    const flex = (dir: "row" | "column", gap: number, ai: string, jc: string): Record<string, Setting> => ({
      content_width: "full", flex_direction: dir, flex_gap: { unit: "px", size: px(gap, 200), column: String(px(gap, 200)), row: String(px(gap, 200)), isLinked: true }, flex_align_items: ai, flex_justify_content: jc,
    });

    // Emits an item (leaf or container) and, for containers, its children laid out inside.
    const emitItem = (it: It, depth: number): El | null => {
      if (it.n.kind === "text") return widget(it);
      if (it.n.kind === "vector" && !it.kids.length) return placeholder(it);
      if (it.n.kind === "image" && !it.kids.length) return placeholder(it);
      const b = button(it);
      if (b) return b;
      const f = it.n, all: It[] = [...(f.children ?? []).map((c): It => ({ n: c, kids: [] })), ...it.kids];
      const fill = fillOf(f.fills[0]);
      const style: Record<string, Setting> = {};
      if (fill) { style.background_background = "classic"; style.background_color = fill; }
      if (f.radius) style.border_radius = { unit: "px", top: String(px(f.radius)), right: String(px(f.radius)), bottom: String(px(f.radius)), left: String(px(f.radius)), isLinked: true };
      if (f.stroke) { style.border_border = "solid"; style.border_width = px4(f.stroke.weight, f.stroke.weight, f.stroke.weight, f.stroke.weight); style.border_color = f.stroke.color; }
      if (f.bgImage || f.kind === "image") {
        images++; style._title = `Background image placeholder: ${f.name}`.slice(0, 100);
        const lum = (h: string) => (0.299 * parseInt(h.slice(1, 3), 16) + 0.587 * parseInt(h.slice(3, 5), 16) + 0.114 * parseInt(h.slice(5, 7), 16)) / 255;
        const cols = all.flatMap((c) => (c.n.kind === "text" ? [opaque(textById.get(c.n.id)?.style.color)] : [])).filter((c): c is string => !!c);
        style.background_background = "classic"; style.background_color = cols.length && cols.filter((c) => lum(c) > 0.6).length * 2 >= cols.length ? "#303841" : "#E5E7EB"; // placeholder until the real image is placed
      }
      if (f.kind === "rect" && !all.length) return { id: id(), elType: "container", settings: { content_width: "full", width: { unit: "px", size: px(f.box.w) }, min_height: { unit: "px", size: px(f.box.h) }, ...style }, elements: [] };
      const kids = nest(all.slice(0, MAX_ITEMS));
      if (f.layout) { // auto layout is exact: keep its direction, gap and padding
        const lay = f.layout, ai = lay.counter === "CENTER" ? "center" : lay.counter === "MAX" ? "flex-end" : "flex-start";
        const jc = lay.primary === "CENTER" ? "center" : lay.primary === "MAX" ? "flex-end" : lay.primary === "SPACE_BETWEEN" ? "space-between" : "flex-start";
        const s = { ...flex(lay.mode === "HORIZONTAL" ? "row" : "column", lay.gap ?? 0, ai, jc), ...style, _element_width: "initial", _element_custom_width: { unit: "px", size: px(f.box.w) } } as Record<string, Setting>;
        if (lay.padding) s.padding = px4(...lay.padding);
        return { id: id(), elType: "container", settings: s, elements: kids.map((k) => emitItem(k, depth + 1)).filter((x): x is El => !!x) };
      }
      return emitContainer(kids, f.box, { ...style, _element_width: "initial", _element_custom_width: { unit: "px", size: px(f.box.w) } }, depth);
    };

    function emitGroup(g: Group | It, depth: number): El | null {
      if (!isGroup(g)) return emitItem(g, depth);
      const kids = g.parts.map((p) => emitGroup(p, depth + 1)).filter((x): x is El => !!x);
      if (!kids.length) return null;
      return { id: id(), elType: "container", settings: flex(g.dir, g.gap, align(g), justify(g, g.box)), elements: kids };
    }

    function emitContainer(items: It[], outer: Box, style: Record<string, Setting>, depth: number): El | null {
      if (!items.length) return { id: id(), elType: "container", settings: { ...style, content_width: "full", min_height: { unit: "px", size: px(outer.h) } }, elements: [] };
      const g = cut(items);
      const inner = boxOf(g), pad = px4(inner.y - outer.y, right(outer) - right(inner), bottom(outer) - bottom(inner), inner.x - outer.x);
      const dir = isGroup(g) ? g.dir : "column", parts = isGroup(g) ? g.parts : [g];
      const kids = parts.map((p) => emitGroup(p, depth + 1)).filter((x): x is El => !!x);
      const ai = isGroup(g) ? align(g) : "flex-start", jc = isGroup(g) ? justify(g, inner) : "flex-start";
      return { id: id(), elType: "container", settings: { ...flex(dir, isGroup(g) ? g.gap : 0, ai, jc), padding: pad, ...style }, elements: kids };
    }

    // Page level: containment, then each top-level band becomes a boxed container so its background spans the page.
    const items = nest(roots.slice(0, MAX_ITEMS).map((t): It => ({ n: t, kids: [] })));
    skipped = roots.length - Math.min(roots.length, MAX_ITEMS);
    const top = cut(items), parts = isGroup(top) && top.dir === "column" ? top.parts : [top];
    const elements: El[] = [], bands: Band[] = [];
    for (const p of parts) {
      const el = emitGroup(p, 0);
      if (!el) continue;
      const bx = boxOf(p), margin = Math.max(0, Math.min(bx.x - region.x, right(region) - right(bx)));
      el.settings.content_width = "boxed"; el.settings.boxed_width = { unit: "px", size: Math.max(320, Math.round(region.w - 2 * margin)) };
      elements.push(el); bands.push({ name: isGroup(p) ? "" : p.n.name, box: bx, text: textOf(el) });
    }
    const notes = ["Draft only: nothing is published. Layout is inferred from positions in the design, so check each section."];
    if (images) notes.push(`${images} image(s) are not placed yet; a sized placeholder keeps the space.`);
    if (icons) notes.push(`${icons} icon/vector shape(s) are not placed yet; a sized placeholder keeps the space.`);
    if (buttons) notes.push(`${buttons} button(s) were detected from filled frames with one text label; they have no link yet.`);
    if (flattened) notes.push(`${flattened} text layer(s) have mixed colours or weights; they are flattened to one style.`);
    if (skipped) notes.push(`${skipped} layer(s) beyond the ${MAX_ITEMS} limit were skipped.`);
    return { doc: { kind, key, title, elements, summary: { sections: elements.length, texts }, notes }, bands };
  };

  // Header and footer are top-level bands: named so, or (header) a thin band at the very top, or (footer) the last band with legal text.
  const title = d.meta.fileName ?? "design", docs: Doc[] = [];
  const built = desktop.map((p) => ({ p, ...build("page", safeKey(`page:${p.id}`), p.name || "Untitled page", p.box, d.sections.filter((s) => s.pageId === p.id && s.tree).map((s) => s.tree!)) }));
  const isHeader = (b: Band, p: Box) => HEADER_NAME.test(b.name) || (b.box.y - p.y < 120 && b.box.h <= 200 && b.box.w >= p.w * 0.9);
  const isFooter = (b: Band) => FOOTER_NAME.test(b.name) || (b.box.h >= 80 && LEGAL.test(b.text));
  const kinds = built.map((x) => {
    const k: ("header" | "footer" | "page")[] = x.bands.map((b, i) => (i === 0 && isHeader(b, x.p.box) ? "header" : "page"));
    const f = x.bands.findIndex((b, i) => i > 0 && i === x.bands.length - 1 && isFooter(b)); // a page that is only one band is a page, not a footer // conservative: link columns above the legal band stay in the page
    if (f >= 0) k[f] = "footer";
    return k;
  });
  const chrome = (kind: "header" | "footer", docKey: string, label: string) => {
    const at = built.findIndex((_, pi) => kinds[pi].includes(kind));
    if (at < 0) return;
    const els = built[at].doc.elements.filter((_, i) => kinds[at][i] === kind);
    docs.push({ ...built[at].doc, kind, key: docKey, title: `${label} - ${title}`, elements: els, summary: { sections: els.length, texts: 0 } });
  };
  chrome("header", "header:main", "Header");
  chrome("footer", "footer:main", "Footer");
  built.forEach((x, pi) => {
    const els = x.doc.elements.filter((_, i) => kinds[pi][i] === "page");
    if (els.length) docs.push({ ...x.doc, elements: els, summary: { sections: els.length, texts: x.doc.summary.texts } });
  });
  return docs;
}

const textOf = (e: El): string => [e.settings.title, e.settings.editor, e.settings.text].filter((v): v is string => typeof v === "string").join(" ") + " " + e.elements.map(textOf).join(" ");
