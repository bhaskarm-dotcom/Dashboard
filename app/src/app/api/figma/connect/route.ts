import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { fail, guard } from "@/lib/server/api";
import { authorizeUrl, figmaConfigured } from "@/lib/server/figma";

export async function GET(req: NextRequest) {
  const g = await guard(req);
  if ("res" in g) return g.res;
  if (!figmaConfigured()) return fail(503, "figma_not_configured", "Figma OAuth is not configured on the server");
  const state = randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(authorizeUrl(state));
  res.cookies.set("figma_oauth_state", state, { httpOnly: true, sameSite: "lax", secure: req.nextUrl.protocol === "https:", maxAge: 600, path: "/api/figma" });
  return res;
}
