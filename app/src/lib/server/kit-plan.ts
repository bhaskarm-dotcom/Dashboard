import type { DesignData } from "@/lib/validation/design";

export type KitColor = { id: string; title: string; color: string };
export type KitType = { id: string; title: string; family: string; weight: string; size: number; line_height: number | null; letter_spacing: number; transform: "" };
export type KitPlan = { colors: KitColor[]; typography: KitType[]; notes: string[] };

const opaque = (h: string | null | undefined): h is string => !!h && /^#[0-9A-F]{6}$/i.test(h);
const fnv = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0).toString(16).padStart(8, "0").slice(0, 6); };
const top = <K>(m: Map<K, number>, skip: Set<K> = new Set()) => [...m].filter(([k]) => !skip.has(k)).sort((a, b) => b[1] - a[1])[0]?.[0];
const bump = <K>(m: Map<K, number>, k: K) => m.set(k, (m.get(k) ?? 0) + 1);
const saturation = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const mx = Math.max(r, g, b); return mx ? (mx - Math.min(r, g, b)) / mx : 0; };
const mode = (xs: number[]) => { const m = new Map<number, number>(); xs.forEach((x) => bump(m, x)); return top(m) ?? null; };
const validWeight = (w: number) => String(Math.min(900, Math.max(100, Math.round(w / 100) * 100)));

/**
 * Proposes Elementor global colours and fonts from extracted design data. Deterministic: same data, same plan.
 * The four system slots are chosen by simple rules, listed in `notes`, so a person can check them in the preview.
 */
export function planKit(d: DesignData): KitPlan {
  const notes: string[] = [];
  const used = new Set<string>(), colors: KitColor[] = [];
  const all = d.colors.filter((c) => opaque(c.hex)).map((c) => c.hex.toUpperCase());
  const skippedAlpha = d.colors.length - all.length;
  if (skippedAlpha) notes.push(`${skippedAlpha} semi-transparent colour(s) were left out of the global colours.`);

  const bodyText = new Map<string, number>(), headText = new Map<string, number>(), fills = new Map<string, number>();
  for (const t of d.text) {
    const c = t.style.color?.toUpperCase();
    if (!opaque(c) || !t.style.size) continue;
    bump(t.style.size >= 28 ? headText : bodyText, c);
  }
  for (const s of d.sections) { const f = s.fills[0]?.toUpperCase(); if (opaque(f)) bump(fills, f); }

  const slot = (id: string, title: string, hex: string | undefined, why: string) => {
    if (!hex) { notes.push(`No ${id} colour could be chosen (${why}); the site's current ${id} colour is left alone.`); return; }
    colors.push({ id, title, color: hex }); used.add(hex); notes.push(`${id} = ${hex}: ${why}.`);
  };
  slot("primary", "Primary (headings)", top(headText) ?? top(bodyText), "the most used colour of large text");
  slot("text", "Text", top(bodyText, used) ?? top(bodyText), "the most used colour of body text");
  slot("secondary", "Secondary (background)", top(fills, used), "the most used section background colour");
  const accent = all.slice(0, 15).filter((h) => !used.has(h) && saturation(h) > 0.35).sort((a, b) => saturation(b) - saturation(a))[0];
  slot("accent", "Accent", accent, "the most saturated of the commonly used colours");
  for (const hex of all.slice(0, 40)) {
    if (colors.length >= 24) break;
    if (!used.has(hex)) { colors.push({ id: `d2e${hex.slice(1).toLowerCase()}`, title: `Design ${hex}`, color: hex }); used.add(hex); }
  }

  // Typography: group text layers by font + size + weight.
  const groups = new Map<string, { font: string; size: number; weight: number; n: number; lh: number[]; ls: number[] }>();
  for (const t of d.text) {
    const { font, size, weight } = t.style;
    if (!font || !size || !weight) continue;
    const k = `${font}|${size}|${weight}`, g = groups.get(k) ?? { font, size, weight, n: 0, lh: [], ls: [] };
    g.n++; if (t.style.lineHeight) g.lh.push(Math.round((t.style.lineHeight / size) * 100) / 100); if (t.style.letterSpacing !== null) g.ls.push(Math.round(t.style.letterSpacing * 10) / 10);
    groups.set(k, g);
  }
  const ranked = [...groups.values()].sort((a, b) => b.n - a.n || b.size - a.size);
  const taken = new Set<string>(), typography: KitType[] = [];
  const toType = (g: (typeof ranked)[number], id: string, title: string): KitType => {
    const lh = mode(g.lh);
    return { id, title, family: g.font, weight: validWeight(g.weight), size: Math.round(g.size * 10) / 10, line_height: lh && lh >= 0.5 && lh <= 5 ? lh : null, letter_spacing: Math.max(-20, Math.min(50, mode(g.ls) ?? 0)), transform: "" };
  };
  const key = (g: (typeof ranked)[number]) => `${g.font}|${g.size}|${g.weight}`;
  const tslot = (id: string, title: string, g: (typeof ranked)[number] | undefined, why: string) => {
    if (!g) { notes.push(`No ${id} font style could be chosen (${why}); the site's current one is left alone.`); return; }
    taken.add(key(g)); typography.push(toType(g, id, title)); notes.push(`${id} font = ${g.font} ${g.size}px/${g.weight}: ${why}.`);
  };
  tslot("text", "Body", ranked.find((g) => g.size >= 14 && g.size <= 20 && g.weight <= 500) ?? ranked[0], "the most used regular text style between 14 and 20 px");
  tslot("primary", "Primary heading", ranked.filter((g) => g.size >= 36 && !taken.has(key(g))).sort((a, b) => b.n - a.n || b.size - a.size)[0], "the most used heading style of 36 px or more");
  tslot("secondary", "Secondary heading", ranked.filter((g) => g.size >= 24 && g.size < 36 && !taken.has(key(g)))[0], "the most used style between 24 and 35 px");
  tslot("accent", "Accent (buttons, nav)", ranked.filter((g) => g.size <= 20 && g.weight >= 600 && !taken.has(key(g)))[0], "the most used bold style of 20 px or less");
  for (const g of ranked) {
    if (typography.length >= 16) break;
    if (g.n >= 2 && !taken.has(key(g))) { taken.add(key(g)); typography.push(toType(g, `d2e${fnv(key(g))}`, `${g.font} ${g.size}/${g.weight}`)); }
  }
  if (!colors.length && !typography.length) notes.push("The design has no usable colours or text styles.");
  return { colors, typography, notes };
}
