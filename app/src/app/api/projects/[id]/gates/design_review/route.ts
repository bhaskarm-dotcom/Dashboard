import type { NextRequest } from "next/server";
import { z } from "zod";
import { fail, guard, isUuid, ok, parse } from "@/lib/server/api";

// Human gate after Agent 1. The model cannot pass it; only a signed-in owner can.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "not_found", "Project not found");
  const p = await parse(req, z.object({ approved: z.boolean() }));
  if ("res" in p) return p.res;
  const { data, error } = await g.supabase.from("projects").update({ status: p.value.approved ? "in_progress" : "draft" })
    .eq("id", id).eq("status", "awaiting_approval").select("id").maybeSingle();
  if (error) return fail(500, "db", "Could not record the decision");
  if (!data) return fail(409, "not_waiting", "This project is not waiting for approval");
  await g.supabase.from("project_events").insert({ project_id: id, type: p.value.approved ? "gate.approved" : "gate.rejected", message: p.value.approved ? "Design review approved" : "Design review sent back" });
  return ok({ approved: p.value.approved });
}
