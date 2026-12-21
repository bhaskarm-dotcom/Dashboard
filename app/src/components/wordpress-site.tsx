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
type Change = { list: string; id: string; op: "add" | "update"; before: Record<string, unknown> | null; after: Record<string, unknown> };
type Preview = { notes: string[]; changes: Change[]; unchanged: number; backup_id?: string | null };
type Backup = { id: string; time: number; label: string };
type PlannedDoc = { kind: "header" | "footer" | "page"; key: string; title: string; summary: { sections: number; texts: number }; notes: string[] };
type DocResult = { mode: string; op: "create" | "update"; unchanged: boolean; elements: number; edit_url?: string; backup_id?: string | null };

const describe = (c: Change) => {
  const a = c.after as { color?: string; title?: string; typography_font_family?: string; typography_font_weight?: string; typography_font_size?: { size?: number } };
  const what = a.color ? a.color : `${a.typography_font_family} ${a.typography_font_size?.size}px / ${a.typography_font_weight}`;
  return `${c.op === "add" ? "Add" : "Change"} ${c.list.replace("_", " ")} "${a.title}": ${what}`;
};

export function WordPressSite({ projectId, site, status, hasExtract }: { projectId: string; site: WpSite | null; status: string; hasExtract: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [replacing, setReplacing] = useState(false);
  const base = `/api/projects/${projectId}/wordpress`;
  const [preview, setPreview] = useState<Preview | null>(null);
  const [backups, setBackups] = useState<Backup[] | null>(null);
  const [confirm, setConfirm] = useState("");
  const approved = status === "in_progress";
  const [docs, setDocs] = useState<PlannedDoc[] | null>(null);
  const [docPreview, setDocPreview] = useState<Record<string, DocResult>>({});

  async function planDocs() {
    setBusy("plan");
    try { setDocs(await api<PlannedDoc[]>(`${base}/documents`)); setDocPreview({}); }
    catch (err) { toast.error((err as Error).message); }
    setBusy(null);
  }
  async function docCall(key: string, mode: "preview" | "apply") {
    setBusy(`${mode}:${key}`);
    try {
      const r = await api<DocResult>(`${base}/documents`, { method: "POST", json: { mode, key, requestId: mode === "apply" ? crypto.randomUUID() : undefined, confirm: confirm || undefined } });
      if (mode === "apply") { toast.success(r.unchanged ? "Already up to date." : `Saved as a draft. Backup ${r.backup_id ?? "none"} was made first.`); await loadBackups(); }
      setDocPreview((p) => ({ ...p, [key]: r }));
    } catch (err) { toast.error((err as Error).message); }
    setBusy(null);
  }

  async function previewKit() {
    setBusy("preview");
    try { setPreview(await api<Preview>(`${base}/kit`, { method: "POST", json: { mode: "preview" } })); }
    catch (err) { toast.error((err as Error).message); }
    setBusy(null);
  }
  async function applyKit() {
    setBusy("apply");
    try {
      const r = await api<Preview>(`${base}/kit`, { method: "POST", json: { mode: "apply", requestId: crypto.randomUUID(), confirm: confirm || undefined } });
      toast.success(r.changes.length ? `Applied ${r.changes.length} change(s). Backup ${r.backup_id} was made first.` : "Nothing to change: the site already matches.");
      setPreview(null); setConfirm(""); await loadBackups();
    } catch (err) { toast.error((err as Error).message); }
    setBusy(null);
  }
  async function loadBackups() {
    try { setBackups(await api<Backup[]>(`${base}/backups`)); } catch (err) { toast.error((err as Error).message); }
  }
  async function rollback(backupId: string) {
    setBusy("rollback");
    try {
      await api(`${base}/rollback`, { method: "POST", json: { backupId, confirm: confirm || undefined } });
      toast.success("Rolled back"); await loadBackups();
    } catch (err) { toast.error((err as Error).message); }
    setBusy(null);
  }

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
            <li>The <strong>Design to Elementor Bridge</strong> plugin installed and activated on it (<a className="underline" href="/d2e-bridge.zip" download>download the plugin</a>, then in WordPress: Plugins &gt; Add New &gt; Upload Plugin &gt; Activate).</li>
            <li>The <strong>site address</strong>, starting with https://.</li>
            <li>An <strong>administrator username</strong> and an <strong>Application Password</strong> for it (WordPress: Users &gt; Profile &gt; Application Passwords). This is not the normal login password and can be revoked at any time.</li>
            <li>The <strong>connection secret</strong>, shown in WordPress under Settings &gt; D2E Bridge once the plugin is active.</li>
          </ol>
          <p className="mt-1.5">This version can set the site&apos;s global colours and fonts and save pages, the header and the footer as drafts, after you preview and apply them. A backup is made first and you can roll back.</p>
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

        {site && (
          <div className="space-y-3 rounded-md border p-3">
            <p className="text-sm font-medium">Global colours and fonts</p>
            <p className="text-xs text-muted-foreground">Proposed from the extracted design. Nothing changes until you apply, and a backup is made first.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={!!busy || !hasExtract} onClick={previewKit}>{busy === "preview" && <Loader2 className="size-4 animate-spin" />} Preview changes</Button>
              <Button variant="outline" size="sm" disabled={!!busy} onClick={loadBackups}>Show backups</Button>
            </div>
            {!hasExtract && <p className="text-xs text-muted-foreground">Extract the design first.</p>}
            {preview && (
              <div className="space-y-2 text-sm">
                <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">{preview.notes.map((n) => <li key={n}>{n}</li>)}</ul>
                {preview.changes.length ? (
                  <ul className="max-h-64 space-y-0.5 overflow-auto rounded-md border p-2 text-xs">{preview.changes.map((c) => <li key={c.list + c.id}>{describe(c)}</li>)}</ul>
                ) : <p className="text-xs text-muted-foreground">The site already matches. Nothing to change.</p>}
                <p className="text-xs text-muted-foreground">{preview.changes.length} change(s), {preview.unchanged} already the same.</p>
                {site.is_production && <Input aria-label="Type the site name to confirm" placeholder={`Type "${site.label}" to confirm`} value={confirm} onChange={(e) => setConfirm(e.target.value)} />}
                <Button size="sm" disabled={!!busy || !approved || !preview.changes.length} onClick={applyKit}>{busy === "apply" && <Loader2 className="size-4 animate-spin" />} Apply to site</Button>
                {!approved && <p className="text-xs text-muted-foreground">Approve the design review first.</p>}
              </div>
            )}
            {backups && (
              backups.length ? (
                <ul className="divide-y rounded-md border text-xs">
                  {backups.map((b) => (
                    <li key={b.id} className="flex items-center justify-between gap-2 px-2 py-1.5">
                      <span>{new Date(b.time * 1000).toLocaleString()} · {b.label}</span>
                      <Button variant="outline" size="sm" disabled={!!busy} onClick={() => rollback(b.id)}>Roll back to this</Button>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-xs text-muted-foreground">No backups yet.</p>
            )}
          </div>
        )}

        {site && (
          <div className="space-y-3 rounded-md border p-3">
            <p className="text-sm font-medium">Header, footer and pages (drafts)</p>
            <p className="text-xs text-muted-foreground">A first draft built from the design&apos;s text, colours and spacing. Everything is saved as a <strong>draft</strong>, so visitors see nothing until you publish it in WordPress. Images are not placed yet. A backup is made before any change.</p>
            <Button variant="outline" size="sm" disabled={!!busy || !hasExtract} onClick={planDocs}>{busy === "plan" && <Loader2 className="size-4 animate-spin" />} Plan from design</Button>
            {docs && (docs.length ? (
              <ul className="divide-y rounded-md border text-xs">
                {docs.map((d) => {
                  const r = docPreview[d.key];
                  return (
                    <li key={d.key} className="space-y-1 px-2 py-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span><Badge variant="secondary">{d.kind}</Badge> {d.title} · {d.summary.sections} section(s), {d.summary.texts} text layer(s)</span>
                        <span className="flex gap-2">
                          <Button variant="outline" size="sm" disabled={!!busy} onClick={() => docCall(d.key, "preview")}>{busy === `preview:${d.key}` && <Loader2 className="size-4 animate-spin" />} Preview</Button>
                          <Button size="sm" disabled={!!busy || !approved || !r || r.unchanged || r.mode === "apply"} onClick={() => docCall(d.key, "apply")}>{busy === `apply:${d.key}` && <Loader2 className="size-4 animate-spin" />} Save as draft</Button>
                        </span>
                      </div>
                      {r && <p className="text-muted-foreground">{r.mode === "apply" ? (r.unchanged ? "Already up to date." : `Saved as a draft${r.backup_id ? ` (backup ${r.backup_id})` : ""}.`) : r.unchanged ? "Already up to date." : r.op === "create" ? "Will create a new draft." : "Will update the existing draft."} {r.edit_url && /^https?:\/\//.test(r.edit_url) && <a className="underline" href={r.edit_url} target="_blank" rel="noreferrer">Open in Elementor</a>}</p>}
                    </li>
                  );
                })}
              </ul>
            ) : <p className="text-xs text-muted-foreground">No pages found in the extracted design.</p>)}
            {docs?.[0] && <ul className="list-disc space-y-0.5 pl-4 text-xs text-muted-foreground">{[...new Set(docs.flatMap((d) => d.notes))].slice(0, 6).map((n) => <li key={n}>{n}</li>)}</ul>}
            {site.is_production && docs && <Input aria-label="Type the site name to confirm" placeholder={`Type "${site.label}" to confirm`} value={confirm} onChange={(e) => setConfirm(e.target.value)} />}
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
