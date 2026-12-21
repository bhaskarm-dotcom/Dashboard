import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { sign } from "@/lib/server/bridge-sign";
import { BridgeError, bridgeGet, checkSiteUrl } from "@/lib/server/bridge-client";

describe("bridge signature", () => {
  it("matches the PHP plugin's test vector byte for byte", () => {
    const vector = readFileSync(path.resolve(process.cwd(), "../wordpress-plugin/d2e-bridge/tests/vector.txt"), "utf8").trim();
    expect(sign("secret-1234567890", "GET", "/d2e/v1/status", "", "1700000000", "nonce-abcdefghijklmnop", "")).toBe(vector);
  });
});

describe("checkSiteUrl (SSRF guard)", () => {
  const pub = async () => ["93.184.216.34"];
  it("accepts a public https site and trims the trailing slash", async () => expect((await checkSiteUrl("https://example.com/blog/", pub)).pathname).toBe("/blog"));
  it("rejects http, credentials, query strings and junk", async () => {
    for (const [u, code] of [["http://example.com", "https_required"], ["https://u:p@example.com", "bad_url"], ["https://example.com/?a=1", "bad_url"], ["nonsense", "bad_url"]])
      await expect(checkSiteUrl(u, pub)).rejects.toThrow(code);
  });
  it("rejects hosts that resolve to private, loopback or metadata addresses", async () => {
    for (const ip of ["127.0.0.1", "10.0.0.5", "192.168.1.9", "172.20.0.1", "169.254.169.254", "100.64.0.1", "::1", "fd00::1"])
      await expect(checkSiteUrl("https://evil.example", async () => [ip])).rejects.toThrow("private_address");
    await expect(checkSiteUrl("https://example.com", async () => ["93.184.216.34", "10.0.0.1"])).rejects.toThrow("private_address");
    await expect(checkSiteUrl("https://127.0.0.1")).rejects.toThrow("private_address");
  });
});

describe("bridgeGet", () => {
  const creds = { siteUrl: "https://example.com", username: "u", appPassword: "p", secret: "s".repeat(20) };
  it("signs the request and falls back to ?rest_route= on 404", async () => {
    const urls: string[] = [];
    const f = (async (u: string, init: RequestInit) => {
      urls.push(u);
      const h = init.headers as Record<string, string>;
      expect(h["X-D2E-Signature"]).toMatch(/^[0-9a-f]{64}$/);
      expect(init.redirect).toBe("manual");
      return u.includes("wp-json") ? new Response("{}", { status: 404 }) : new Response('{"wordpress":"6.9"}');
    }) as unknown as typeof fetch;
    // public host is not resolvable offline, so allow the guard through for this unit test
    process.env.ALLOW_PRIVATE_WP = "true";
    try { expect(await bridgeGet(creds, "/d2e/v1/status", f)).toEqual({ wordpress: "6.9" }); } finally { delete process.env.ALLOW_PRIVATE_WP; }
    expect(urls[1]).toContain("rest_route=%2Fd2e%2Fv1%2Fstatus");
  });
  it("maps rejection and redirects to safe codes", async () => {
    process.env.ALLOW_PRIVATE_WP = "true";
    try {
      for (const [status, code] of [[403, "rejected"], [302, "redirected"], [429, "locked"]] as const)
        await expect(bridgeGet(creds, "/d2e/v1/status", (async () => new Response("", { status })) as unknown as typeof fetch)).rejects.toThrow(new BridgeError(code).message);
    } finally { delete process.env.ALLOW_PRIVATE_WP; }
  });
});
