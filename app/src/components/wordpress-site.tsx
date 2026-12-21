"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, timeAgo } from "@/lib/client-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Status = { wordpress?: string | null; elementor?: string | null; elementor_pro?: string | null; theme?: string | null; error?: string };
export type WpSite = { id: string; label: string; site_url: string; username: string; is_production: boolean; last_status: Status | null; last_checked_at: string | null };

/** One WordPress site per project. */
export function WordPressSite({ projectId, site }: { projectId: string; site: WpSite | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [replacing, setReplacing] = useState(false);
  const base = `/api/projects/${projectId}/wordpress`;

  async function run(name: string, fn: () => Promise<unknown>, okMsg: string) {
    setBusy(name);
    try { await fn(); toast.success(okMsg); setReplacing(false); } catch (err) { toast.error((err as Error).message); }
    setBusy(null);
    router.refresh();
  }
  function connect(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    void run("save", () => api(base, { method: "PUT", json: {
      label: f.get("label"), site_url: f.get("site_url"), username: f.get("username"), app_password: f.get("app_password"), secret: f.get("secret"), is_production: f.get("is_production") === "on",
    } }), "Site connected");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">WordPress site</CardTitle>
        <CardDescription>Where this project will be built. Passwords and secrets are stored encrypted and never shown again.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
          <p className="mb-1 font-medium text-foreground">What we need from you</p>
          <ol className="list-decimal space-y-0.5 pl-4">
            <li>A <strong>staging</strong> copy of the site with Elementor and Elementor Pro active. Never use the live site.</li>
            <li>The <strong>Design to Elementor Bridge</strong> plugin installed and activated on it (ask your admin for the plugin folder).</li>
            <li>The <strong>site address</strong>, starting with https://.</li>
            <li>An <strong>administrator username</strong> and an <strong>Application Password</strong> for it (WordPress: Users &gt; Profile &gt; Application Passwords). This is not the normal login password and can be revoked at any time.</li>
            <li>The <strong>connection secret</strong>, shown in WordPress under Settings &gt; D2E Bridge once the plugin is active.</li>
          </ol>
          <p className="mt-1.5">This version only reads the site&apos;s Elementor setup. It cannot change anything yet.</p>
        </div>

        {site && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
            <div className="min-w-0">
              <p className="font-medium">{site.label} {site.is_production ? <Badge variant="destructive">Live site</Badge> : <Badge variant="secondary">Staging</Badge>}</p>
              <p className="truncate text-xs text-muted-foreground">{site.site_url} · {site.username}</p>
              <p className="text-xs text-muted-foreground">
                {site.last_status?.error ? `Last check failed (${site.last_status.error})` : site.last_status ? `WordPress ${site.last_status.wordpress} · Elementor ${site.last_status.elementor ?? "not found"} · Pro ${site.last_status.elementor_pro ?? "not found"} · theme ${site.last_status.theme ?? "?"}` : "Not checked"}
                {site.last_checked_at && ` · checked ${timeAgo(site.last_checked_at)}`}
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={!!busy} onClick={() => run("test", () => api(`${base}/test`, { method: "POST" }), "Connection works")}>{busy === "test" && <Loader2 className="size-4 animate-spin" />} Test</Button>
              <Button variant="outline" size="sm" disabled={!!busy} onClick={() => setReplacing((v) => !v)}>Change</Button>
              <Button variant="outline" size="sm" disabled={!!busy} onClick={() => run("remove", () => api(base, { method: "DELETE" }), "Site removed")}>Remove</Button>
            </div>
          </div>
        )}

        {(!site || replacing) && (
          <form onSubmit={connect} className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="wp-label">Name</Label><Input id="wp-label" name="label" required maxLength={80} placeholder="BeWealth staging" /></div>
            <div className="space-y-1.5"><Label htmlFor="wp-url">Site address</Label><Input id="wp-url" name="site_url" type="url" required placeholder="https://staging.example.com" /></div>
            <div className="space-y-1.5"><Label htmlFor="wp-user">Administrator username</Label><Input id="wp-user" name="username" required autoComplete="off" /></div>
            <div className="space-y-1.5"><Label htmlFor="wp-pass">Application Password</Label><Input id="wp-pass" name="app_password" type="password" required autoComplete="off" /></div>
            <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="wp-secret">Connection secret (Settings &gt; D2E Bridge in WordPress)</Label><Input id="wp-secret" name="secret" type="password" required autoComplete="off" /></div>
            <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="is_production" /> This is a live site (publishing will need extra approval)</label>
            <div className="sm:col-span-2"><Button type="submit" disabled={!!busy}>{busy === "save" && <Loader2 className="size-4 animate-spin" />} Connect site</Button></div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
