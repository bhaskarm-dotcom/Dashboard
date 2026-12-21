import { describe, expect, it } from "vitest";
import { planKit } from "@/lib/server/kit-plan";
import type { DesignData } from "@/lib/validation/design";

const box = { x: 0, y: 0, w: 1, h: 1 };
const txt = (n: number, size: number, weight: number, color: string, lineHeight = size * 1.5) => Array.from({ length: n }, (_, i) => ({
  id: `${size}-${weight}-${i}`, sectionId: "s", name: "t", characters: "x", runs: [],
  style: { font: "Inter", size, weight, lineHeight, letterSpacing: 0, align: null, color },
}));
const d = {
  schema: "design-data/v1", meta: { fileKey: "k", fileName: "n", extractedAt: "", truncated: false }, source: { type: "fig_file", url: null },
  pages: [], assets: [], uncertainties: [], spacing: [], typography: [],
  sections: [{ id: "s", pageId: "p", name: "Hero", type: "FRAME", box, layout: { mode: null, gap: null, padding: null }, fills: ["#F4EDE0"], nodeCount: 1 }],
  colors: [{ hex: "#192F39", count: 50, verified: true }, { hex: "#717E84", count: 40, verified: true }, { hex: "#E9C87A", count: 30, verified: true }, { hex: "#FFFFFF33", count: 9, verified: true }, { hex: "#F4EDE0", count: 5, verified: true }],
  text: [...txt(5, 56, 600, "#192F39", 64), ...txt(4, 28, 600, "#192F39"), ...txt(30, 16, 400, "#717E84"), ...txt(6, 16, 700, "#E9C87A")],
} as unknown as DesignData;

describe("planKit", () => {
  const p = planKit(d);
  it("fills the four system colour slots by the stated rules", () => {
    const by = Object.fromEntries(p.colors.map((c) => [c.id, c.color]));
    expect(by).toMatchObject({ primary: "#192F39", text: "#717E84", secondary: "#F4EDE0", accent: "#E9C87A" });
  });
  it("leaves out transparent colours and says so", () => {
    expect(p.colors.some((c) => c.color.length > 7)).toBe(false);
    expect(p.notes.join(" ")).toContain("semi-transparent");
  });
  it("fills the typography slots", () => {
    const by = Object.fromEntries(p.typography.map((t) => [t.id, t]));
    expect(by.text).toMatchObject({ family: "Inter", size: 16, weight: "400", line_height: 1.5 });
    expect(by.primary).toMatchObject({ size: 56, weight: "600", line_height: 1.14 });
    expect(by.secondary).toMatchObject({ size: 28 });
    expect(by.accent).toMatchObject({ size: 16, weight: "700" });
  });
  it("is deterministic and uses ids the plugin accepts", () => {
    expect(planKit(d)).toEqual(p);
    for (const x of [...p.colors, ...p.typography]) expect(x.id).toMatch(/^[a-z0-9_-]{1,20}$/);
  });
  it("copes with an empty design", () => {
    const e = planKit({ ...d, text: [], colors: [], sections: [] });
    expect(e.colors).toEqual([]);
    expect(e.notes.join(" ")).toContain("no usable");
  });
});
