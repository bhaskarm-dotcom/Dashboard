import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { fail, guard, isUuid, ok, parse } from "@/lib/server/api";
import { checkSiteUrl } from "@/lib/server/bridge-client";
import { checkConnection, connectionSchema, errorResponse, sealCreds } from "@/lib/server/wp-connections";

export const maxDuration = 60;
const COLS = "id,label,site_url,username,is_production,last_status,last_checked_at";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "not_found", "Project not found");
  const { data, error } = await g.supabase.from("wordpress_connections").select(COLS).eq("project_id", id).maybeSingle();
  if (error) return fail(500, "db", "Could not load the WordPress site");
  return ok(data);
}

/** Connects (or replaces) this project's site, only after the bridge answers a signed status request. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { id: projectId } = await params;
  if (!isUuid(projectId)) return fail(404, "not_found", "Project not found");
  const p = await parse(req, connectionSchema);
  if ("res" in p) return p.res;
  const v = p.value;
  const { data: project } = await g.supabase.from("projects").select("id").eq("id", projectId).maybeSingle();
  if (!project) return fail(404, "not_found", "Project not found");

  let status, url: string;
  try {
    const u = await checkSiteUrl(v.site_url);
    url = `${u.origin}${u.pathname}`;
    status = await checkConnection({ siteUrl: url, username: v.username, appPassword: v.app_password, secret: v.secret });
  } catch (e) {
    const [s, code, msg] = errorResponse(e);
    return fail(s, code, msg);
  }
  const id = randomUUID();
  let ciphertext: string;
  try { ciphertext = sealCreds(g.user.id, id, { appPassword: v.app_password, secret: v.secret }); }
  catch { return fail(500, "server_config", "Server encryption key is not configured"); }
  await g.supabase.from("wordpress_connections").delete().eq("project_id", projectId); // one site per project
  const { data, error } = await g.supabase.from("wordpress_connections")
    .insert({ id, project_id: projectId, label: v.label, site_url: url, username: v.username, ciphertext, is_production: v.is_production, last_status: status, last_checked_at: new Date().toISOString() })
    .select(COLS).single();
  if (error) return fail(500, "db", "Could not save the connection");
  await g.supabase.from("project_events").insert({ project_id: projectId, type: "wordpress.connected", message: `WordPress site connected: ${v.label}` });
  return ok(data, 201);
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "not_found", "Project not found");
  const { error } = await g.supabase.from("wordpress_connections").delete().eq("project_id", id);
  if (error) return fail(500, "db", "Could not remove the site");
  await g.supabase.from("project_events").insert({ project_id: id, type: "wordpress.removed", message: "WordPress site removed" });
  return ok({ deleted: true });
}
