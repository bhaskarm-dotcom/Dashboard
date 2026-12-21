import type { NextRequest } from "next/server";
import { z } from "zod";
import { fail, guard, isUuid, ok, parse } from "@/lib/server/api";
import { mapLabelled, parseModelReply, promptFor } from "@/lib/server/answer-mapper";
import { chat, getUserKey, resolveConfig } from "@/lib/server/openrouter";
import { parseQuestions } from "@/lib/review-questions";

export const maxDuration = 120;
const body = z.object({ runId: z.string().uuid(), note: z.string().trim().max(8000).default("") });

/** Saves the user's one free-text reply and works out which question each part answers. Unanswered questions keep their default. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const { id } = await params;
  if (!isUuid(id)) return fail(404, "not_found", "Project not found");
  const p = await parse(req, body);
  if ("res" in p) return p.res;
  const { runId, note } = p.value;
  const { supabase: sb, user } = g;

  const { data: run } = await sb.from("agent_runs").select("output").eq("id", runId).eq("project_id", id).maybeSingle();
  if (!run) return fail(404, "not_found", "Review not found");
  const questions = parseQuestions(run.output);

  if (!note) { // cleared: back to defaults
    await sb.from("review_notes").delete().eq("run_id", runId);
    await sb.from("review_answers").delete().eq("run_id", runId);
    return ok({ answered: [], defaults: questions.map((q) => q.id), method: "none" });
  }
  const saved = await sb.from("review_notes").upsert({ run_id: runId, project_id: id, note, updated_at: new Date().toISOString() }, { onConflict: "run_id" });
  if (saved.error) return fail(500, "db", "Could not save your answers");

  let mapped: Map<string, string> | null = null, method = "model";
  try {
    const key = await getUserKey(sb, user.id), config = await resolveConfig(sb, "design_review");
    if (key && config) {
      const r = await chat({ sb, ownerId: user.id, agent: "design_review", projectId: id, config: { ...config, temperature: 0, max_tokens: 1500 }, key, messages: promptFor(note, questions), response_format: { type: "json_object" } });
      mapped = parseModelReply(r.content, questions);
    }
  } catch { /* fall back below */ }
  if (!mapped) { mapped = mapLabelled(note, questions); method = "labels"; }

  await sb.from("review_answers").delete().eq("run_id", runId);
  const rows = questions.flatMap((q) => (mapped.has(q.id) ? [{ run_id: runId, question_id: q.id, project_id: id, question: q.question, default_action: q.defaultAction, answer: mapped.get(q.id)! }] : []));
  if (rows.length) {
    const { error } = await sb.from("review_answers").insert(rows);
    if (error) return fail(500, "db", "Could not save your answers");
  }
  return ok({ answered: rows.map((r) => r.question_id), defaults: questions.filter((q) => !mapped.has(q.id)).map((q) => q.id), method });
}
