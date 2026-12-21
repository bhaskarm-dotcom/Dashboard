import { describe, expect, it } from "vitest";
import { designDataSchema } from "@/lib/validation/design";
import { extractFromFigma, normaliseFigma, parseFigmaUrl } from "@/lib/server/design-extract";

const red = { r: 1, g: 0, b: 0, a: 1 };
const frame = {
  id: "1:1", name: "Home", type: "FRAME", absoluteBoundingBox: { x: 0, y: 0, width: 1440, height: 2000 },
  children: [
    { id: "1:2", name: "Hero", type: "FRAME", layoutMode: "VERTICAL", itemSpacing: 24, paddingTop: 80, paddingRight: 40, paddingBottom: 80, paddingLeft: 40,
      absoluteBoundingBox: { x: 0, y: 0, width: 1440, height: 600 }, fills: [{ type: "SOLID", color: { r: 0, g: 0, b: 0, a: 1 } }],
      children: [
        { id: "1:3", name: "Title", type: "TEXT", characters: "Grow your wealth", style: { fontFamily: "Inter", fontSize: 48, fontWeight: 700, lineHeightPx: 56 },
          fills: [{ type: "SOLID", color: { r: 1, g: 1, b: 1, a: 1 } }],
          characterStyleOverrides: [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0],
          styleOverrideTable: { 1: { fills: [{ type: "SOLID", color: red, boundVariables: { color: {} } }] } } },
        { id: "1:4", name: "Photo", type: "RECTANGLE", fills: [{ type: "IMAGE", imageRef: "abc" }], absoluteBoundingBox: { x: 0, y: 0, width: 400, height: 300 } },
        { id: "1:5", name: "Hidden", type: "TEXT", characters: "nope", visible: false },
      ] },
    { id: "1:6", name: "Footer", type: "FRAME", children: [] },
  ],
};

describe("normaliseFigma", () => {
  const d = normaliseFigma([frame], { fileKey: "K", fileName: "BeWealth", url: "https://www.figma.com/design/K/x" });
  it("matches the design-data/v1 schema", () => expect(designDataSchema.safeParse(d).success).toBe(true));
  it("maps frames to pages and children to sections", () => {
    expect(d.pages).toHaveLength(1);
    expect(d.sections.map((s) => s.name)).toEqual(["Hero", "Footer"]);
    expect(d.sections[0].layout).toEqual({ mode: "VERTICAL", gap: 24, padding: [80, 40, 80, 40] });
  });
  it("keeps text, mixed-colour runs and skips hidden layers", () => {
    expect(d.text).toHaveLength(1);
    expect(d.text[0].runs).toEqual([{ start: 5, end: 10, color: "#FF0000", font: null, size: null, weight: null }]);
  });
  it("flags variable-bound colours and missing auto layout instead of guessing", () => {
    expect(d.colors.find((c) => c.hex === "#FF0000")?.verified).toBe(false);
    expect(d.uncertainties.map((u) => u.code)).toEqual(expect.arrayContaining(["colour_bound_to_variable", "no_auto_layout", "assets_not_downloaded"]));
  });
  it("lists image assets", () => expect(d.assets).toEqual([expect.objectContaining({ kind: "image", imageRef: "abc" })]));
});

describe("parseFigmaUrl / extractFromFigma", () => {
  it("parses key and node id", () => expect(parseFigmaUrl("https://www.figma.com/design/zpNb/BeWealth?node-id=47-12")).toEqual({ fileKey: "zpNb", nodeId: "47:12" }));
  it("rejects other hosts", () => expect(parseFigmaUrl("https://evil.com/design/abc/x")).toBeNull());
  it("maps API errors to safe codes", async () => {
    const f = (async () => new Response("{}", { status: 403 })) as typeof fetch;
    await expect(extractFromFigma("https://www.figma.com/design/K/x?node-id=1-1", "t", f)).rejects.toThrow("figma_no_access");
  });
  it("fetches the named node", async () => {
    const f = (async (u: string) => { expect(u).toContain("/nodes?ids=1%3A1"); return new Response(JSON.stringify({ name: "F", nodes: { "1:1": { document: frame } } })); }) as unknown as typeof fetch;
    const d = await extractFromFigma("https://www.figma.com/design/K/x?node-id=1-1", "t", f);
    expect(d.meta.fileName).toBe("F");
  });
});

describe("responsive frames and states", () => {
  const f = (id: string, name: string, w: number, children: unknown[] = []) => ({ id, name, type: "FRAME", absoluteBoundingBox: { x: 0, y: 0, width: w, height: 800 }, children: [{ id: id + "s", name: "Hero", type: "FRAME", children }] });
  const set = { id: "9:0", name: "Button", type: "COMPONENT_SET", children: [
    { id: "9:1", name: "State=Default", type: "COMPONENT" }, { id: "9:2", name: "State=Hover, Size=L", type: "COMPONENT" }, { id: "9:3", name: "Size=S", type: "COMPONENT" }] };
  const d = normaliseFigma([f("1:1", "Home", 1440, [set]), f("2:1", "Home - Tablet", 820), f("3:1", "Home Mobile", 390), f("4:1", "About Mobile", 390)], { fileKey: "K", fileName: null, url: null });
  it("classifies frames by width and pairs them with the desktop frame", () => {
    expect(d.pages.map((p) => [p.breakpoint, p.variantOf ?? null])).toEqual([["desktop", null], ["tablet", "1:1"], ["mobile", "1:1"], ["mobile", null]]);
    expect(d.uncertainties.map((u) => u.code)).toContain("responsive_unpaired");
  });
  it("finds state variants only on state-like properties", () => {
    expect(d.states.map((s) => [s.component, s.state])).toEqual([["Button", "default"], ["Button", "hover"]]);
    expect(designDataSchema.safeParse(d).success).toBe(true);
  });
});
