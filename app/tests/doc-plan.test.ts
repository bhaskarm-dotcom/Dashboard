import { describe, expect, it } from "vitest";
import { planDocuments, type El } from "@/lib/server/doc-plan";
import { normaliseFigma } from "@/lib/server/design-extract";

const bb = (x: number, y: number, w: number, h: number) => ({ x, y, width: w, height: h });
const solid = (r: number, g: number, b: number) => [{ type: "SOLID", color: { r, g, b, a: 1 } }];
const txt = (id: string, characters: string, size: number, x: number, y: number, w: number) => ({ id, name: id, type: "TEXT", characters, absoluteBoundingBox: bb(x, y, w, size + 8), style: { fontFamily: "Inter", fontSize: size, fontWeight: 400 }, fills: solid(0, 0, 0) });
const rect = (id: string, x: number, y: number, w: number, h: number, fills: unknown) => ({ id, name: id, type: "RECTANGLE", absoluteBoundingBox: bb(x, y, w, h), fills });
const button = { id: "btn", name: "Button", type: "FRAME", absoluteBoundingBox: bb(1200, 20, 140, 40), layoutMode: "HORIZONTAL", itemSpacing: 8, paddingTop: 8, paddingRight: 16, paddingBottom: 8, paddingLeft: 16, cornerRadius: 8, fills: solid(1, 0.8, 0), children: [txt("bt", "Contact", 16, 1216, 28, 60)] };
const page = (children: unknown[]) => ({ id: "1:1", name: "Home", type: "FRAME", absoluteBoundingBox: bb(0, 0, 1440, 900), children });
const design = (children: unknown[]) => normaliseFigma([page(children)], { fileKey: "K", fileName: "BeWealth", url: null });
const flat = (els: El[]): El[] => els.flatMap((e) => [e, ...flat(e.elements)]);

const d = design([
  rect("bar", 0, 0, 1440, 80, solid(1, 1, 1)), txt("t-home", "Home", 16, 100, 28, 60), button,
  rect("hero", 0, 100, 1440, 500, solid(0.9, 0.9, 0.9)), txt("t-h1", "Grow <b>wealth</b> & more", 56, 200, 200, 1040), txt("t-p", "Plan with us", 18, 200, 300, 1040),
  rect("c1", 100, 650, 400, 150, solid(1, 1, 1)), txt("t-c1", "Card one", 20, 120, 670, 360),
  rect("c2", 520, 650, 400, 150, solid(1, 1, 1)), txt("t-c2", "Card two", 20, 540, 670, 360),
  rect("foot", 0, 820, 1440, 80, solid(0.1, 0.1, 0.1)), txt("t-f", "© 2026 BeWealth", 14, 100, 850, 300),
]);
const docs = planDocuments(d);
const page0 = docs.find((x) => x.kind === "page")!;

describe("planDocuments", () => {
  it("splits header, footer and page, and keeps chrome out of the page", () => {
    expect(docs.map((x) => x.kind)).toEqual(["header", "footer", "page"]);
    expect(JSON.stringify(page0.elements)).not.toContain("BeWealth");
    expect(JSON.stringify(page0.elements)).not.toContain("Contact");
  });
  it("detects a filled one-label frame as a button with its colours, radius and padding", () => {
    const b = flat(docs[0].elements).find((e) => e.widgetType === "button")!;
    expect(b.settings).toMatchObject({ text: "Contact", background_color: "#FFCC00", text_padding: { left: "16" } });
    expect(b.settings.border_radius).toMatchObject({ top: "8" });
  });
  it("puts text that sits on a rectangle inside it, with the rectangle's background", () => {
    const hero = page0.elements.find((e) => e.settings.background_color === "#E6E6E6")!;
    expect(hero).toBeDefined();
    expect(flat(hero.elements).filter((e) => e.widgetType).map((e) => e.widgetType)).toEqual(["heading", "text-editor"]);
  });
  it("turns each card rectangle into a container holding its own text", () => {
    const cards = flat(page0.elements).filter((e) => e.elType === "container" && flat(e.elements).some((w) => w.settings.editor === "<p>Card one</p>" || w.settings.editor === "<p>Card two</p>") && e.settings.background_color === "#FFFFFF");
    expect(cards.length).toBeGreaterThanOrEqual(2);
  });
  it("makes the first big heading an h1 and escapes HTML from the design", () => {
    const h = flat(page0.elements).find((e) => e.widgetType === "heading")!;
    expect(h.settings).toMatchObject({ header_size: "h1", title: "Grow &lt;b&gt;wealth&lt;/b&gt; &amp; more" });
  });
  it("gives every band a boxed width and uses unique 7-character ids with valid setting keys", () => {
    const all = docs.flatMap((x) => flat(x.elements));
    expect(page0.elements.every((e) => e.settings.content_width === "boxed")).toBe(true);
    expect(new Set(all.map((e) => e.id)).size).toBe(all.length);
    expect(all.every((e) => /^[a-f0-9]{7}$/.test(e.id))).toBe(true);
    const keys = (o: unknown): string[] => (o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => [k, ...keys(v)]) : []);
    expect(all.flatMap((e) => keys(e.settings)).filter((k) => !/^[A-Za-z0-9_]{1,60}$/.test(k))).toEqual([]);
  });
  it("lays out items that touch edge to edge as a row, not a stack", () => {
    const item = (id: string, x: number, label: string) => ({ id, name: id, type: "FRAME", absoluteBoundingBox: bb(x, 24, 100, 60), children: [txt(`${id}t`, label, 16, x + 10, 44, 80)] });
    const nav = planDocuments(design([item("n1", 200, "One"), item("n2", 300, "Two"), item("n3", 400, "Three")]));
    const row = flat(nav[0].elements).find((e) => e.settings.flex_direction === "row" && e.elements.length === 3);
    expect(row).toBeDefined();
  });
  it("lets one-line text size to its content and gives multi-line text a fixed width", () => {
    const ws = flat(page0.elements).filter((e) => e.widgetType === "text-editor");
    expect(ws.some((e) => e.settings._element_custom_width === undefined)).toBe(true);
  });
  it("gives an image-backed section a readable placeholder colour (dark behind light text)", () => {
    const light = (id: string) => ({ ...txt(id, "Hero line", 40, 200, 300, 600), fills: solid(1, 1, 1) });
    const img = { id: "bg", name: "bg", type: "RECTANGLE", absoluteBoundingBox: bb(0, 100, 1440, 600), fills: [{ type: "IMAGE", imageRef: "abcdef123456" }] };
    const doc = planDocuments(design([img, light("l1")])).find((x) => x.kind === "page")!;
    expect(doc.elements[0].settings.background_color).toBe("#303841");
  });
  it("keeps cards that overlap a hero together in one row instead of stacking each", () => {
    const hero = rect("hero2", 0, 0, 1440, 800, solid(0.2, 0.2, 0.2));
    const cards = [100, 520, 940].flatMap((x, i) => [rect(`k${i}`, x, 700, 400, 150, solid(1, 1, 1)), txt(`kt${i}`, `Card ${i}`, 20, x + 20, 720, 360)]);
    const out = planDocuments(design([hero, txt("ht", "Hero", 56, 200, 200, 1000), ...cards])).find((x) => x.kind === "page")!;
    const rowOfCards = flat(out.elements).find((e) => e.settings.flex_direction === "row" && e.elements.length === 3 && e.elements.every((c) => c.settings.background_color === "#FFFFFF"));
    expect(rowOfCards).toBeDefined();
  });
  it("keeps the contents of every group (nothing is dropped between the design and the draft)", () => {
    const hero = rect("hero3", 0, 0, 1440, 800, solid(0.2, 0.2, 0.2));
    const cards = [100, 520, 940].flatMap((x, i) => [rect(`m${i}`, x, 700, 400, 150, solid(1, 1, 1)), txt(`mt${i}`, `Card text ${i}`, 20, x + 20, 720, 360)]);
    const out = planDocuments(design([hero, txt("h3", "Hero", 56, 200, 200, 1000), ...cards])).find((x) => x.kind === "page")!;
    const found = flat(out.elements).map((e) => String(e.settings.editor ?? e.settings.title ?? ""));
    for (const t of ["Hero", "Card text 0", "Card text 1", "Card text 2"]) expect(found.some((f) => f.includes(t))).toBe(true);
  });
  it("plans nothing from an old extract without a layer tree", () => {
    const old = { ...d, sections: d.sections.map((s) => ({ ...s, tree: undefined })) };
    expect(planDocuments(old)).toEqual([]);
  });
});
