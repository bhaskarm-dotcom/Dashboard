import { NextResponse, type NextRequest } from "next/server";
import { guard } from "@/lib/server/api";
import { exchangeAndStore } from "@/lib/server/figma";

export async function GET(req: NextRequest) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  const back = (r: string, why?: string) => {
    if (why) console.error("figma oauth failed:", why); // safe code only, never tokens
    const res = NextResponse.redirect(new URL(`/settings?figma=${r}${why ? `&why=${encodeURIComponent(why)}` : ""}`, req.url));
    res.cookies.delete({ name: "figma_oauth_state", path: "/api/figma" });
    return res;
  };
  const q = req.nextUrl.searchParams;
  const state = req.cookies.get("figma_oauth_state")?.value;
  const code = q.get("code");
  if (q.get("error")) return back("failed", `figma_${q.get("error")}`);
  if (!code) return back("failed", "no_code");
  if (!state || q.get("state") !== state) return back("failed", "state_mismatch");
  try {
    await exchangeAndStore(g.supabase, g.user.id, code);
    return back("connected");
  } catch (e) {
    return back("failed", e instanceof Error ? e.message.slice(0, 40) : "unknown");
  }
}
