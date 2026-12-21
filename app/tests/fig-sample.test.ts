import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { designDataSchema } from "@/lib/validation/design";
import { extractFromFig } from "@/lib/server/fig-parse";

// Real-file smoke test: runs only when FIG_SAMPLE points at a .fig file.
const sample = process.env.FIG_SAMPLE;
describe.skipIf(!sample || !existsSync(sample))("real .fig sample", () => {
  it("extracts valid design data", () => {
    const t = Date.now();
    const d = extractFromFig(new Uint8Array(readFileSync(sample!)), { fileName: "sample" });
    console.log(JSON.stringify({
      ms: Date.now() - t, name: d.meta.fileName, truncated: d.meta.truncated, pages: d.pages.length, sections: d.sections.length, text: d.text.length,
      runs: d.text.filter((x) => x.runs.length).length, assets: d.assets.length, colors: d.colors.slice(0, 8), fonts: d.typography.slice(0, 6),
      unc: Object.entries(d.uncertainties.reduce((a: Record<string, number>, u) => ({ ...a, [u.code]: (a[u.code] ?? 0) + 1 }), {})),
      firstPages: d.pages.slice(0, 5).map((p) => `${p.name} ${p.box.w}x${p.box.h}`), sampleText: d.text.slice(0, 3).map((x) => x.characters.slice(0, 50)),
      jsonMB: +(JSON.stringify(d).length / 1e6).toFixed(2),
    }, null, 1));
    expect(designDataSchema.safeParse(d).success).toBe(true);
  });
});
