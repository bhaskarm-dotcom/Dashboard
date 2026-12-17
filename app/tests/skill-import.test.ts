import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { parseSkill, safePath, SkillImportError } from "@/lib/server/skill-import";

const z = (files: Record<string, string | Uint8Array>) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === "string" ? strToU8(v) : v])));
const good = { "my-skill/SKILL.md": "---\nname: my-skill\n---\nhi", "my-skill/agents/01-a.md": "agent" };
const fails = (b: Uint8Array, re: RegExp) => expect(() => parseSkill(b)).toThrow(re);

describe("safePath", () => {
  it("rejects traversal, absolute, backslash, drive, control chars", () => {
    for (const p of ["../x", "a/../b", "/etc/passwd", "a\\b", "C:/x", "a//b", "a/\0b", "./a"]) expect(() => safePath(p), p).toThrow(SkillImportError);
  });
  it("accepts normal paths", () => expect(safePath("agents/01-a.md")).toBe("agents/01-a.md"));
});

describe("parseSkill", () => {
  it("parses a valid package, classifies files, strips the root folder", () => {
    const r = parseSkill(z({ ...good, "my-skill/templates/t.md": "t", "my-skill/reference/r.md": "r", "my-skill/tools/x.ps1": "Write-Host" }));
    expect(r.name).toBe("my-skill");
    expect(r.files.map((f) => [f.path, f.kind])).toEqual([
      ["agents/01-a.md", "agent"], ["reference/r.md", "reference"], ["SKILL.md", "skill"], ["templates/t.md", "template"], ["tools/x.ps1", "tool"],
    ]);
    expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
  it("uses the top folder as name when frontmatter has none", () => {
    expect(parseSkill(z({ "other-name/SKILL.md": "no frontmatter", "other-name/agents/a.md": "x" })).name).toBe("other-name");
  });
  it("rejects garbage, empty, missing SKILL.md, missing agents", () => {
    fails(new Uint8Array([1, 2, 3]), /valid/);
    fails(z({ "a/agents/x.md": "x" }), /SKILL\.md is missing/);
    fails(z({ "a/SKILL.md": "x" }), /No agent files/);
  });
  it("rejects zip-slip entries", () => {
    fails(z({ "my-skill/../../evil.md": "x", ...good }), /Unsafe path/);
    fails(z({ "/abs/SKILL.md": "x" }), /Unsafe path/);
  });
  it("rejects multiple roots and loose root files", () => {
    fails(z({ ...good, "other/x.md": "x" }), /one top-level folder/);
    fails(z({ "SKILL.md": "x" }), /one top-level folder/);
  });
  it("rejects disallowed types, binary and non-UTF-8 content", () => {
    fails(z({ ...good, "my-skill/tools/a.exe": "MZ" }), /not allowed/);
    fails(z({ ...good, "my-skill/tools/a.md": new Uint8Array([65, 0, 66]) }), /Binary/);
    fails(z({ ...good, "my-skill/tools/a.md": new Uint8Array([0xff, 0xfe, 0xfd]) }), /UTF-8/);
  });
  it("rejects zip bombs (ratio), oversized files and too many files", () => {
    fails(z({ ...good, "my-skill/reference/bomb.md": "A".repeat(900_000) }), /compression ratio/);
    const noise = new Uint8Array(1_100_000).map((_, i) => (i * 2654435761) >>> 24);
    fails(z({ ...good, "my-skill/reference/big.md": noise }), /too large|Binary/);
    fails(z({ ...good, ...Object.fromEntries(Array.from({ length: 301 }, (_, i) => [`my-skill/reference/f${i}.md`, String(i)])) }), /More than/);
  });
  it("rejects bad skill names", () => {
    fails(z({ "X/SKILL.md": "---\nname: Bad Name!\n---", "X/agents/a.md": "x" }), /lowercase/);
  });
  it("parses the real design-to-wordpress package", () => {
    const p = path.resolve(import.meta.dirname, "../../skills/original/design-to-wordpress-v1.skill");
    const r = parseSkill(new Uint8Array(readFileSync(p)));
    expect(r.name).toBe("design-to-wordpress");
    const by = (k: string) => r.files.filter((f) => f.kind === k).length;
    expect([by("skill"), by("agent"), by("template"), by("reference")]).toEqual([1, 9, 9, 11]);
    expect(by("tool")).toBeGreaterThan(20);
  });
});
