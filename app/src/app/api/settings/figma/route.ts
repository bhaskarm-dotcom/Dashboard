import type { NextRequest } from "next/server";
import { fail, guard, ok } from "@/lib/server/api";
import { figmaConfigured } from "@/lib/server/figma";

export async function GET(req: NextRequest) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { data, error } = await g.supabase.from("provider_secrets").select("updated_at").eq("provider", "figma").maybeSingle();
  if (error) return fail(500, "db", "Could not load Figma status");
  return ok({ available: figmaConfigured(), connected: !!data });
}

export async function DELETE(req: NextRequest) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { error } = await g.supabase.from("provider_secrets").delete().eq("provider", "figma");
  if (error) return fail(500, "db", "Could not disconnect Figma");
  return ok({ connected: false });
}
