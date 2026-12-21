import zlib from "node:zlib";
import { zipSync } from "fflate";
import { compileSchema, encodeBinarySchema, parseSchema } from "kiwi-schema";
import { describe, expect, it } from "vitest";
import { designDataSchema } from "@/lib/validation/design";
import { extractFromFig, FigError } from "@/lib/server/fig-parse";

const schema = parseSchema(`
enum NodeType { DOCUMENT = 1; CANVAS = 2; FRAME = 3; TEXT = 4; }
struct GUID { uint sessionID; uint localID; }
struct ParentIndex { GUID guid; string position; }
struct Vec { float x; float y; }
struct Matrix { float m00; float m01; float m02; float m10; float m11; float m12; }
struct FontName { string family; string style; }
message TextData { string characters = 1; }
message Node { GUID guid = 1; ParentIndex parentIndex = 2; NodeType type = 3; string name = 4; Vec size = 5; Matrix transform = 6; TextData textData = 7; float fontSize = 8; FontName fontName = 9; }
message Message { Node[] nodeChanges = 1; }
`);
const g = (l: number) => ({ sessionID: 0, localID: l });
const mk = (nodes: object[], codec: (b: Buffer) => Buffer = zlib.deflateRawSync) => {
  const data = compileSchema(schema).encodeMessage({ nodeChanges: nodes });
  const parts = [codec(Buffer.from(encodeBinarySchema(schema))), codec(Buffer.from(data))];
  const head = Buffer.alloc(12); head.write("fig-kiwi"); head.writeUInt32LE(110, 8);
  const body = parts.flatMap((p) => { const n = Buffer.alloc(4); n.writeUInt32LE(p.length); return [n, p]; });
  return zipSync({ "canvas.fig": Buffer.concat([head, ...body]), "meta.json": Buffer.from('{"file_name":"Demo"}') });
};
const nodes = [
  { guid: g(0), type: "DOCUMENT", name: "Document" },
  { guid: g(1), parentIndex: { guid: g(0), position: "a" }, type: "CANVAS", name: "Design" },
  { guid: g(2), parentIndex: { guid: g(1), position: "a" }, type: "FRAME", name: "Home", size: { x: 1440, y: 900 }, transform: { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0 } },
  { guid: g(3), parentIndex: { guid: g(2), position: "a" }, type: "FRAME", name: "Hero", size: { x: 1440, y: 500 }, transform: { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0 } },
  { guid: g(4), parentIndex: { guid: g(3), position: "a" }, type: "TEXT", name: "Title", size: { x: 300, y: 40 }, transform: { m00: 1, m01: 0, m02: 20, m10: 0, m11: 1, m12: 30 }, textData: { characters: "Hello" }, fontSize: 40, fontName: { family: "Inter", style: "Semi Bold" } },
];

describe("extractFromFig", () => {
  it("reads pages, sections and text from a .fig (deflate and zstd chunks)", () => {
    for (const codec of [zlib.deflateRawSync, (b: Buffer) => zlib.zstdCompressSync(b)]) {
      const d = extractFromFig(mk(nodes, codec), { fileName: "x.fig" });
      expect(designDataSchema.safeParse(d).success).toBe(true);
      expect(d.source.type).toBe("fig_file");
      expect(d.meta.fileName).toBe("Demo");
      expect(d.pages.map((p) => p.name)).toEqual(["Home"]);
      expect(d.sections.map((s) => s.name)).toEqual(["Hero"]);
      expect(d.text[0]).toMatchObject({ characters: "Hello", style: { font: "Inter", size: 40, weight: 600 } });
      expect(d.uncertainties.map((u) => u.code)).toContain("colour_check_pending");
    }
  });
  it("skips non-design pages", () => {
    const n = nodes.map((x) => (x.name === "Design" ? { ...x, name: "Style guide" } : x));
    expect(() => extractFromFig(mk(n), { fileName: "x" })).toThrow("fig_no_frames");
  });
  it("rejects files that are not a .fig with safe codes", () => {
    expect(() => extractFromFig(new Uint8Array([1, 2, 3]), { fileName: "x" })).toThrow(FigError);
    expect(() => extractFromFig(zipSync({ "canvas.fig": Buffer.from("not kiwi at all....") }), { fileName: "x" })).toThrow("fig_not_a_fig");
    expect(() => extractFromFig(zipSync({ "other.txt": Buffer.from("x") }), { fileName: "x" })).toThrow("fig_no_canvas");
  });
});
