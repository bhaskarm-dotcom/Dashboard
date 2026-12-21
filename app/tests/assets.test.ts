import { describe, expect, it } from "vitest";
import { normaliseFigma } from "@/lib/server/design-extract";
import { sniffImage, storeAssets } from "@/lib/server/assets";
import { designDataSchema } from "@/lib/validation/design";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2]);
const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 1, 2]);
const img = (id: string, ref: string) => ({ id, name: id, type: "RECTANGLE", fills: [{ type: "IMAGE", imageRef: ref }], absoluteBoundingBox: { x: 0, y: 0, width: 10, height: 10 } });
const base = () => normaliseFigma([{ id: "1:1", name: "Home", type: "FRAME", absoluteBoundingBox: { x: 0, y: 0, width: 1440, height: 900 },
  children: [{ id: "1:2", name: "Hero", type: "FRAME", children: [img("a", "aaaaaaaa11"), img("b", "bbbbbbbb22"), img("c", "cccccccc33"), img("d", "../../etc/x"), img("e", "aaaaaaaa11")] }] }], { fileKey: "K", fileName: null, url: null });

describe("sniffImage", () => {
  it("trusts content, not names", () => {
    expect(sniffImage(png)?.ext).toBe("png");
    expect(sniffImage(gif)).toBeNull();
  });
});

describe("storeAssets", () => {
  it("stores each image once, records the path, and reports what it skipped", async () => {
    const stored: string[] = [];
    const bytes: Record<string, Uint8Array | null> = { aaaaaaaa11: png, bbbbbbbb22: gif, cccccccc33: null };
    const d = await storeAssets(base(), { get: async (r) => bytes[r] ?? null, put: async (p) => (stored.push(p), true), dir: "u/p/assets" });
    expect(stored).toEqual(["u/p/assets/aaaaaaaa11.png"]);
    expect(d.assets.filter((a) => a.storagePath).map((a) => a.id)).toEqual(["a", "e"]);
    const codes = d.uncertainties.map((u) => u.code);
    expect(codes).toEqual(expect.arrayContaining(["images_not_downloaded", "images_unsupported_type"]));
    expect(codes).not.toContain("assets_not_downloaded");
    expect(designDataSchema.safeParse(d).success).toBe(true);
  });
  it("never lets a path-like imageRef reach storage", async () => {
    const stored: string[] = [];
    await storeAssets(base(), { get: async () => png, put: async (p) => (stored.push(p), true), dir: "d" });
    expect(stored.some((p) => p.includes(".."))).toBe(false);
  });
});
