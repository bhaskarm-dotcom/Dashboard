import type { SupabaseClient } from "@supabase/supabase-js";
import { decrypt, encrypt, secretAad } from "@/lib/server/crypto";

export const FIGMA_SCOPE = "file_content:read";
type Stored = { access: string; refresh: string; expires_at: number };

export const figmaConfigured = () => !!(process.env.FIGMA_CLIENT_ID && process.env.FIGMA_CLIENT_SECRET);
export const redirectUri = () => `${process.env.APP_URL ?? "http://localhost:3000"}/api/figma/callback`;

export function authorizeUrl(state: string): string {
  const q = new URLSearchParams({
    client_id: process.env.FIGMA_CLIENT_ID!, redirect_uri: redirectUri(), scope: FIGMA_SCOPE, state, response_type: "code",
  });
  return `https://www.figma.com/oauth?${q}`;
}

async function tokenCall(path: "token" | "refresh", body: Record<string, string>) {
  const basic = Buffer.from(`${process.env.FIGMA_CLIENT_ID}:${process.env.FIGMA_CLIENT_SECRET}`).toString("base64");
  const res = await fetch(`https://api.figma.com/v1/oauth/${path}`, {
    method: "POST", signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Basic ${basic}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
  if (!res.ok) throw new Error(`figma_${res.status}`);
  const d = await res.json();
  if (typeof d?.access_token !== "string") throw new Error("figma_bad_response");
  return { access: d.access_token as string, refresh: (d.refresh_token as string | undefined) ?? null, expires_in: Number(d.expires_in) || 3600 };
}

async function save(sb: SupabaseClient, ownerId: string, s: Stored) {
  const row = { ciphertext: encrypt(JSON.stringify(s), secretAad(ownerId, "figma")), last4: s.access.slice(-4), updated_at: new Date().toISOString() };
  // No upsert: ON CONFLICT would need SELECT on ciphertext, which users deliberately lack.
  const upd = await sb.from("provider_secrets").update(row).eq("provider", "figma").select("provider");
  const r = upd.error || upd.data?.length ? upd : await sb.from("provider_secrets").insert({ ...row, owner_id: ownerId, provider: "figma" });
  if (r.error) throw new Error("db");
}

export async function exchangeAndStore(sb: SupabaseClient, ownerId: string, code: string) {
  const t = await tokenCall("token", { redirect_uri: redirectUri(), code, grant_type: "authorization_code" });
  if (!t.refresh) throw new Error("figma_bad_response");
  await save(sb, ownerId, { access: t.access, refresh: t.refresh, expires_at: Date.now() + t.expires_in * 1000 });
}

/** Valid Figma access token for the user (refreshing if it expires within a day), or null if not connected. */
export async function getFigmaToken(sb: SupabaseClient, ownerId: string): Promise<string | null> {
  const { data } = await sb.rpc("get_provider_secret", { p_provider: "figma" });
  if (!data) return null;
  const s = JSON.parse(decrypt(data as string, secretAad(ownerId, "figma"))) as Stored;
  if (s.expires_at - Date.now() > 24 * 3600_000) return s.access;
  const t = await tokenCall("refresh", { refresh_token: s.refresh });
  await save(sb, ownerId, { access: t.access, refresh: t.refresh ?? s.refresh, expires_at: Date.now() + t.expires_in * 1000 });
  return t.access;
}
