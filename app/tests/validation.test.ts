import { describe, expect, it } from "vitest";
import { createProjectSchema, updateProjectSchema, figmaUrl } from "@/lib/validation/project";
import { bytesMatchExt, extOf, pathIsValid, safeName, registerFileSchema, MAX_FILE_BYTES } from "@/lib/validation/files";
import { rateLimited, sameOrigin } from "@/lib/server/api";
import type { NextRequest } from "next/server";

const bytes = (...n: number[]) => new Uint8Array([...n, ...new Array(32).fill(0)]);

describe("project validation", () => {
  it("accepts a figma_url project", () => {
    const r = createProjectSchema.safeParse({ name: " Site ", input_type: "figma_url", figma_url: "https://www.figma.com/design/abc/x" });
    expect(r.success && r.data.name).toBe("Site");
  });
  it("requires figma_url for figma_url type", () => {
    expect(createProjectSchema.safeParse({ name: "a", input_type: "figma_url" }).success).toBe(false);
  });
  it("rejects non-figma, http and lookalike hosts", () => {
    for (const u of ["http://figma.com/x", "https://evil.com/figma.com", "https://figma.com.evil.com/x", "https://notfigma.com/x", "javascript:alert(1)", "https://169.254.169.254/"])
      expect(figmaUrl.safeParse(u).success, u).toBe(false);
  });
  it("rejects empty/oversized names and bad types", () => {
    expect(createProjectSchema.safeParse({ name: "  ", input_type: "pdf" }).success).toBe(false);
    expect(createProjectSchema.safeParse({ name: "x".repeat(121), input_type: "pdf" }).success).toBe(false);
    expect(createProjectSchema.safeParse({ name: "a", input_type: "exe" }).success).toBe(false);
  });
  it("update requires at least one field and ignores unknown ones", () => {
    expect(updateProjectSchema.safeParse({}).success).toBe(false);
    const r = updateProjectSchema.safeParse({ name: "n", status: "completed", owner_id: "x" });
    expect(r.success && Object.keys(r.data)).toEqual(["name"]); // status/owner cannot be changed through PATCH
  });
});

describe("file validation", () => {
  it("extension allow-list", () => {
    expect(extOf("a.PNG")).toBe("png");
    expect(extOf("a.fig")).toBe("fig");
    expect(extOf("a.exe")).toBeNull();
    expect(extOf("noext")).toBeNull();
  });
  it("magic bytes must match extension", () => {
    expect(bytesMatchExt("png", bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe(true);
    expect(bytesMatchExt("png", bytes(0xff, 0xd8, 0xff))).toBe(false);
    expect(bytesMatchExt("jpg", bytes(0xff, 0xd8, 0xff, 0xe0))).toBe(true);
    expect(bytesMatchExt("pdf", new TextEncoder().encode("%PDF-1.7\n..."))).toBe(true);
    expect(bytesMatchExt("pdf", new TextEncoder().encode("<html><script>"))).toBe(false);
    expect(bytesMatchExt("webp", new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe(true);
    expect(bytesMatchExt("webp", new TextEncoder().encode("RIFF\0\0\0\0WAVEfmt "))).toBe(false);
    expect(bytesMatchExt("fig", bytes(0x50, 0x4b, 3, 4))).toBe(true);
    expect(bytesMatchExt("fig", new TextEncoder().encode("fig-kiwi...."))).toBe(true);
    expect(bytesMatchExt("fig", new TextEncoder().encode("MZ executable"))).toBe(false);
  });
  it("storage path must be {uid}/{project}/{uuid}-{name}", () => {
    const uid = "11111111-1111-1111-1111-111111111111", pid = "22222222-2222-2222-2222-222222222222";
    const good = `${uid}/${pid}/33333333-3333-3333-3333-333333333333-design.png`;
    expect(pathIsValid(good, uid, pid)).toBe(true);
    expect(pathIsValid(good, "99999999-9999-9999-9999-999999999999", pid)).toBe(false); // someone else's folder
    expect(pathIsValid(`${uid}/${pid}/../x`, uid, pid)).toBe(false);
    expect(pathIsValid(`${uid}/${pid}/33333333-3333-3333-3333-333333333333-a/b.png`, uid, pid)).toBe(false);
  });
  it("safeName strips path tricks", () => {
    expect(safeName("../../etc/passwd")).not.toMatch(/[/\\]/);
    expect(safeName("..hidden.png")).toBe("hidden.png");
    expect(safeName("")).toBe("file");
  });
  it("size limit", () => {
    const base = { storage_path: "x", file_name: "a.png", kind: "design" };
    expect(registerFileSchema.safeParse({ ...base, size_bytes: MAX_FILE_BYTES }).success).toBe(true);
    expect(registerFileSchema.safeParse({ ...base, size_bytes: MAX_FILE_BYTES + 1 }).success).toBe(false);
    expect(registerFileSchema.safeParse({ ...base, size_bytes: 0 }).success).toBe(false);
  });
});

describe("api guards", () => {
  const req = (method: string, origin: string | null, host = "app.test") =>
    ({ method, headers: { get: (k: string) => (k === "origin" ? origin : k === "host" ? host : null) } }) as unknown as NextRequest;
  it("CSRF: mutating requests need same origin", () => {
    expect(sameOrigin(req("POST", "https://app.test"))).toBe(true);
    expect(sameOrigin(req("POST", "https://evil.test"))).toBe(false);
    expect(sameOrigin(req("POST", null))).toBe(false);
    expect(sameOrigin(req("DELETE", "not a url"))).toBe(false);
    expect(sameOrigin(req("GET", null))).toBe(true);
  });
  it("rate limiter trips after the limit", () => {
    const k = `t-${Math.random()}`;
    const results = Array.from({ length: 5 }, () => rateLimited(k, 3, 60_000));
    expect(results).toEqual([false, false, false, true, true]);
  });
});
