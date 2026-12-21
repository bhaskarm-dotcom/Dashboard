import dns from "node:dns/promises";
import net from "node:net";
import { signedHeaders } from "@/lib/server/bridge-sign";

const MAX_BYTES = 2 * 1024 * 1024;

export class BridgeError extends Error {
  constructor(message: string, public detail?: unknown) { super(message); }
}

function privateAddress(ip: string): boolean {
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80") || v.startsWith("::ffff:127.") || v.startsWith("::ffff:10.") || v.startsWith("::ffff:192.168.") || v.startsWith("::ffff:169.254.");
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
}

/** ALLOW_PRIVATE_WP=true (development only) lets the app reach http:// and local-network sites such as Local by Flywheel. */
export const allowPrivate = () => process.env.ALLOW_PRIVATE_WP === "true";

/** Normalises and checks a site URL. Throws BridgeError with a safe code. */
export async function checkSiteUrl(raw: string, lookup: (h: string) => Promise<string[]> = async (h) => (await dns.lookup(h, { all: true })).map((r) => r.address)): Promise<URL> {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { throw new BridgeError("bad_url"); }
  if (u.username || u.password || u.search || u.hash) throw new BridgeError("bad_url");
  if (u.protocol !== "https:" && !(u.protocol === "http:" && allowPrivate())) throw new BridgeError("https_required");
  if (!allowPrivate()) {
    const ips = net.isIP(u.hostname) ? [u.hostname] : await lookup(u.hostname).catch(() => { throw new BridgeError("dns_failed"); });
    if (!ips.length || ips.some(privateAddress)) throw new BridgeError("private_address");
  }
  u.pathname = u.pathname.replace(/\/+$/, "");
  return u;
}

export type Creds = { siteUrl: string; username: string; appPassword: string; secret: string };

/** One signed request to the bridge. Tries /wp-json, then ?rest_route= for sites with plain permalinks. */
export async function bridgeCall(c: Creds, method: "GET" | "POST", route: string, json?: unknown, f: typeof fetch = fetch): Promise<unknown> {
  const site = await checkSiteUrl(c.siteUrl);
  const auth = "Basic " + Buffer.from(`${c.username}:${c.appPassword}`).toString("base64");
  const body = json === undefined ? "" : JSON.stringify(json); // signed byte for byte
  const attempts: [string, string][] = [
    [`${site.origin}${site.pathname}/wp-json${route}`, ""],
    [`${site.origin}${site.pathname}/?rest_route=${encodeURIComponent(route)}`, `rest_route=${encodeURIComponent(route)}`],
  ];
  let last = 0;
  for (const [url, query] of attempts) {
    let res: Response;
    try {
      res = await f(url, {
        method, body: body || undefined, redirect: "manual", signal: AbortSignal.timeout(60_000),
        headers: { Authorization: auth, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}), ...signedHeaders(c.secret, method, route, query, body) },
      });
    } catch { throw new BridgeError("unreachable"); }
    last = res.status;
    if (res.status >= 300 && res.status < 400) throw new BridgeError("redirected"); // never follow: http->https or other hosts
    const text = await res.text();
    if (text.length > MAX_BYTES) throw new BridgeError("too_large");
    let parsed: any = null; // eslint-disable-line @typescript-eslint/no-explicit-any
    try { parsed = JSON.parse(text); } catch { /* handled below */ }
    if (res.status === 404 && !String(parsed?.code ?? "").startsWith("d2e_")) continue; // not our route: try the plain-permalink form
    if (res.status === 429) throw new BridgeError("locked");
    if (!res.ok) {
      const code = typeof parsed?.code === "string" ? parsed.code : "";
      if (code === "d2e_forbidden" || res.status === 401 || (res.status === 403 && !code.startsWith("d2e_"))) throw new BridgeError("rejected");
      if (code.startsWith("d2e_")) throw new BridgeError(code.slice(4), parsed?.data?.errors ?? parsed?.message);
      throw new BridgeError(`http_${res.status}`);
    }
    if (parsed === null) throw new BridgeError("not_json");
    return parsed;
  }
  throw new BridgeError(last === 404 ? "no_bridge" : "unreachable");
}

export const bridgeGet = (c: Creds, route: string, f?: typeof fetch) => bridgeCall(c, "GET", route, undefined, f);
export const bridgePost = (c: Creds, route: string, json: unknown, f?: typeof fetch) => bridgeCall(c, "POST", route, json, f);
