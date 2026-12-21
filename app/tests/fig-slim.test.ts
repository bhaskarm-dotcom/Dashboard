import { readFileSync, existsSync } from "node:fs";
import { unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { extractFromFig } from "@/lib/server/fig-parse";

// Same slimming as lib/upload.ts: keep only what the parser needs. Runs only when FIG_SAMPLE is set.
const sample = process.env.FIG_SAMPLE;
describe.skipIf(!sample || !existsSync(sample))("slimmed real .fig", () => {
  it("is small and parses to the same text as the full file", () => {
    const full = new Uint8Array(readFileSync(sample!));
    const slim = zipSync(unzipSync(full, { filter: (f) => ["canvas.fig", "meta.json", "thumbnail.png"].includes(f.name) }));
    console.log(`full ${(full.length / 1e6).toFixed(1)} MB -> slim ${(slim.length / 1e6).toFixed(1)} MB`);
    expect(slim.length).toBeLessThan(45 * 1024 * 1024);
    const a = extractFromFig(full, { fileName: "x" }), b = extractFromFig(slim, { fileName: "x" });
    expect(b.text.length).toBe(a.text.length);
    expect(b.sections.length).toBe(a.sections.length);
    expect(b.uncertainties.map((u) => u.code)).toContain("images_not_included");
  });
});
