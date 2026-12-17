import type { NextRequest } from "next/server";
import { fail, guard, ok } from "@/lib/server/api";
import { listModels } from "@/lib/server/openrouter";

export async function GET(req: NextRequest) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  try {
    return ok(await listModels());
  } catch {
    return fail(502, "upstream", "Could not load the OpenRouter model catalogue");
  }
}
