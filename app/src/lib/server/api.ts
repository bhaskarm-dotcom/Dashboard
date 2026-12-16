import { NextResponse, type NextRequest } from "next/server";
import type { ZodType } from "zod";
import { createClient } from "@/lib/supabase/server";

export const ok = (data: unknown, status = 200) => NextResponse.json({ data }, { status });
export const fail = (status: number, code: string, message: string) =>
  NextResponse.json({ error: { code, message } }, { status });

/** CSRF defence for cookie auth: mutating requests must come from our own origin. */
export function sameOrigin(req: NextRequest): boolean {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return true;
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === req.headers.get("host");
  } catch {
    return false;
  }
}

// shortcut: in-memory limiter is per instance; replace with Redis in Phase 3.
const hits = new Map<string, { n: number; reset: number }>();
export function rateLimited(key: string, limit = 60, windowMs = 60_000): boolean {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.reset < now) {
    hits.set(key, { n: 1, reset: now + windowMs });
    return false;
  }
  return ++h.n > limit;
}

export async function guard(req: NextRequest) {
  if (!sameOrigin(req)) return { res: fail(403, "bad_origin", "Cross-origin request rejected") } as const;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { res: fail(401, "unauthenticated", "Sign in required") } as const;
  if (rateLimited(`${data.user.id}:${req.method === "GET" ? "r" : "w"}`, req.method === "GET" ? 300 : 60))
    return { res: fail(429, "rate_limited", "Too many requests") } as const;
  return { supabase, user: data.user } as const;
}

export async function parse<T>(req: NextRequest, schema: ZodType<T>) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return { res: fail(400, "bad_json", "Invalid JSON body") } as const;
  }
  const r = schema.safeParse(body);
  if (!r.success) return { res: fail(422, "validation", r.error.issues[0]?.message ?? "Invalid input") } as const;
  return { value: r.data } as const;
}

export const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);
