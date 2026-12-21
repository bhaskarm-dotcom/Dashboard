import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { bridgeGet, BridgeError, type Creds } from "@/lib/server/bridge-client";
import { decrypt, encrypt } from "@/lib/server/crypto";

export const wpAad = (ownerId: string, id: string) => `${ownerId}:wp:${id}`;

export const connectionSchema = z.object({
  label: z.string().trim().min(1).max(80),
  site_url: z.string().trim().max(300),
  username: z.string().trim().min(1).max(120),
  app_password: z.string().trim().min(8).max(200),
  secret: z.string().trim().min(20).max(200),
  is_production: z.boolean().default(false),
});

export const ERRORS: Record<string, [number, string]> = {
  bad_url: [422, "That is not a valid site address. Use the home URL, for example https://example.com"],
  https_required: [422, "The site must use https://."],
  dns_failed: [422, "Could not find that site. Check the address."],
  private_address: [422, "That address points to a private network, which is not allowed."],
  unreachable: [502, "Could not reach the site."],
  redirected: [422, "The site redirected the request. Use its final address (check http vs https and www)."],
  rejected: [403, "The site refused the login or the connection secret. Check the username, Application Password and secret."],
  locked: [429, "The site is temporarily blocking attempts after too many failures. Wait 10 minutes."],
  no_bridge: [404, "The Design to Elementor Bridge plugin was not found. Install and activate it on the site."],
  not_json: [502, "The site did not answer like the bridge plugin."],
  too_large: [502, "The site's answer was unexpectedly large."],
};
export const errorResponse = (e: unknown): [number, string, string] => {
  const code = e instanceof BridgeError ? e.message : "unknown";
  const [status, msg] = ERRORS[code] ?? [502, "Could not talk to the site."];
  return [status, code, msg];
};

/** Reduces the bridge's /status answer to the fields we show and store. */
export function safeStatus(raw: unknown) {
  const s = (raw ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 60) : null);
  const theme = (s.theme ?? {}) as Record<string, unknown>;
  return {
    bridge: str(s.bridge), wordpress: str(s.wordpress), php: str(s.php), elementor: str(s.elementor), elementor_pro: str(s.elementor_pro),
    theme: str(theme.name), https: s.https === true, environment: str(s.environment),
  };
}

export const sealCreds = (ownerId: string, id: string, c: Pick<Creds, "appPassword" | "secret">) =>
  encrypt(JSON.stringify({ p: c.appPassword, s: c.secret }), wpAad(ownerId, id));

export async function loadCreds(sb: SupabaseClient, ownerId: string, id: string): Promise<Creds | null> {
  const { data } = await sb.rpc("get_wp_connection_secret", { p_id: id });
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return null;
  const k = JSON.parse(decrypt(row.ciphertext, wpAad(ownerId, id))) as { p: string; s: string };
  return { siteUrl: row.site_url, username: row.username, appPassword: k.p, secret: k.s };
}

export const checkConnection = async (c: Creds) => safeStatus(await bridgeGet(c, "/d2e/v1/status"));
