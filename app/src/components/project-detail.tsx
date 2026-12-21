"use client";
import { parseQuestions } from "@/lib/review-questions";
import { WordPressSite, type WpSite } from "@/components/wordpress-site";
import { FigmaNote } from "@/components/figma-note";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Download, Loader2, Play, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { api, formatBytes, INPUT_LABEL, timeAgo } from "@/lib/client-api";
import { uploadProjectFile } from "@/lib/upload";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type Project = { id: string; name: string; description: string | null; input_type: string; figma_url: string | null; status: string; pages_generated: number; created_at: string };
type File_ = { id: string; file_name: string; size_bytes: number; created_at: string };
type Run = { id: string; status: string; output: string | null; error_code: string | null; created_at: string };
type Extract = { extractedAt: string; truncated: boolean; pages: number; sections: number; text: number; images: number; colors: number; fonts: string[]; uncertainties: number };
type Event_ = { id: number; message: string; created_at: string };

export function ProjectDetail({ project, files, events, lastRun, extract, note = "", wpSite = null }: { project: Project; files: File_[]; events: Event_[]; lastRun: Run | null; extract: Extract | null; note?: string; wpSite?: WpSite | null }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [running, setRunning] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [reply, setReply] = useState(note);
  const [over, setOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body: Record<string, unknown> = { name: f.get("name"), description: String(f.get("description") ?? "") || null };
    if (project.input_type === "figma_url") body.figma_url = f.get("figma_url");
    setSaving(true);
    try {
      await api(`/api/projects/${project.id}`, { method: "PATCH", json: body });
      toast.success("Saved");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setUploading(true);
    for (const file of Array.from(list)) {
      try {
        const r = await uploadProjectFile(project.id, file);
        toast.success(r.slimmed ? `Uploaded ${file.name} (design data only; images were left out because of the storage size limit)` : `Uploaded ${file.name}`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Upload failed");
      }
    }
    if (fileInput.current) fileInput.current.value = "";
    setUploading(false);
    router.refresh();
  }

  async function extractDesign(fileId?: string) {
    setExtracting(true);
    try {
      await api(`/api/projects/${project.id}/extract`, { method: "POST", json: fileId ? { fileId } : {} });
      toast.success("Design extracted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Extraction failed");
    } finally {
      setExtracting(false);
      router.refresh();
    }
  }

  async function saveAnswers() {
    if (!lastRun || !questions.length) return;
    const r = await api<{ answered: string[]; defaults: string[]; method: string }>(`/api/projects/${project.id}/answers`, { method: "PUT", json: { runId: lastRun.id, note: reply } });
    if (reply.trim()) toast.info(r.answered.length ? `Matched your reply to ${r.answered.join(", ")}.${r.defaults.length ? ` Defaults used for ${r.defaults.join(", ")}.` : ""}` : "Could not match your reply to a question, so the defaults are used. Start lines with Q-01, Q-02 to be exact.");
  }

  async function decide(approved: boolean) {
    try {
      if (approved) await saveAnswers();
      await api(`/api/projects/${project.id}/gates/design_review`, { json: { approved } });
      toast.success(approved ? "Design review approved" : "Sent back");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not record the decision");
    }
  }

  async function startRun() {
    setRunning(true);
    try {
      await api(`/api/projects/${project.id}/runs`, { method: "POST" });
      toast.success("Design review finished");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Run failed");
    } finally {
      setRunning(false);
      router.refresh();
    }
  }

  async function download(id: string) {
    try {
      const { url } = await api<{ url: string }>(`/api/projects/${project.id}/files/${id}/url`);
      window.open(url, "_blank", "noopener");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not get download link");
    }
  }

  async function remove(id: string) {
    try {
      await api(`/api/projects/${project.id}/files/${id}`, { method: "DELETE" });
      toast.success("File removed");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove file");
    }
  }

  const questions = lastRun?.status === "succeeded" ? parseQuestions(lastRun.output) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{project.name}</h1>
        <StatusBadge status={project.status} />
        <span className="text-sm text-muted-foreground">{INPUT_LABEL[project.input_type]} · created {timeAgo(project.created_at)}</span>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Details</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={save} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="name">Name</Label>
                <Input id="name" name="name" defaultValue={project.name} maxLength={120} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="description">Description</Label>
                <Textarea id="description" name="description" defaultValue={project.description ?? ""} maxLength={2000} rows={3} />
              </div>
              {project.input_type === "figma_url" && (
                <div className="space-y-1.5">
                  <Label htmlFor="figma_url">Figma URL</Label>
                  <Input id="figma_url" name="figma_url" type="url" defaultValue={project.figma_url ?? ""} required />
                  <FigmaNote />
                </div>
              )}
              <Button type="submit" disabled={saving}>{saving && <Loader2 className="size-4 animate-spin" />} Save changes</Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Design files</CardTitle>
            <CardDescription>PNG, JPG, JPEG, WebP, PDF or .fig, up to 200 MB each.</CardDescription>
          </CardHeader>
          <CardContent
            className={`space-y-3 rounded-b-xl transition-colors ${over ? "bg-muted ring-2 ring-ring" : ""}`}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
            onDrop={(e) => { e.preventDefault(); setOver(false); void upload(e.dataTransfer.files); }}
          >
            {files.length ? (
              <ul className="divide-y rounded-md border">
                {files.map((f) => (
                  <li key={f.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                    <span className="min-w-0 truncate">{f.file_name} <span className="text-xs text-muted-foreground">{formatBytes(f.size_bytes)}</span></span>
                    <span className="flex shrink-0">
                      <Button variant="ghost" size="icon" aria-label={`Download ${f.file_name}`} onClick={() => download(f.id)}><Download className="size-4" /></Button>
                      <Button variant="ghost" size="icon" aria-label={`Remove ${f.file_name}`} onClick={() => remove(f.id)}><Trash2 className="size-4" /></Button>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">Drag files here, or use Upload files.</p>
            )}
            <input ref={fileInput} type="file" multiple className="sr-only" id="upload" accept=".png,.jpg,.jpeg,.webp,.pdf,.fig" onChange={(e) => upload(e.target.files)} />
            <Button variant="outline" disabled={uploading} onClick={() => fileInput.current?.click()}>
              {uploading ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} Upload files
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Conversion</CardTitle>
          <CardDescription>Step 1 reads the design from Figma. Step 2 reviews it and lists questions. Nothing is written to WordPress yet.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <p className="text-sm font-medium">1 · Extract design</p>
            <div className="flex flex-wrap gap-2">
              {project.figma_url && (
                <Button variant="outline" onClick={() => extractDesign()} disabled={extracting}>
                  {extracting ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} {extracting ? "Reading…" : "Extract from Figma link"}
                </Button>
              )}
              {files.filter((f) => /\.fig$/i.test(f.file_name)).map((f) => (
                <Button key={f.id} variant="outline" onClick={() => extractDesign(f.id)} disabled={extracting}>
                  {extracting ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} Extract from {f.file_name}
                </Button>
              ))}
            </div>
            {!project.figma_url && !files.some((f) => /\.fig$/i.test(f.file_name)) && <p className="text-xs text-muted-foreground">Upload a .fig file or add a Figma link. PDF and image files cannot be read yet.</p>}
            {extract && (
              <p className="text-sm text-muted-foreground">
                {extract.pages} page · {extract.sections} sections · {extract.text} text layers · {extract.images} images · {extract.colors} colours · fonts: {extract.fonts.join(", ") || "none"} · {extract.uncertainties} open questions
                {extract.truncated && " · design was cut off at the size limit"} ({timeAgo(extract.extractedAt)})
              </p>
            )}
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">2 · Design review</p>
            <Button onClick={startRun} disabled={running || !extract}>
              {running ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} {running ? "Reviewing…" : "Start design review"}
            </Button>
            {!extract && <p className="text-xs text-muted-foreground">Extract the design first.</p>}
            {lastRun && (
              lastRun.status === "failed"
                ? <p className="text-sm text-destructive">Last run failed ({lastRun.error_code}).</p>
                : lastRun.output && <pre className="max-h-[32rem] overflow-auto whitespace-pre-wrap rounded-md border p-3 text-sm">{lastRun.output}</pre>
            )}
          </div>
          {questions.length > 0 && (
            <div className="space-y-1.5 rounded-md border p-3">
              <Label htmlFor="reply" className="text-sm font-medium">Your answers to the questions above ({questions.map((q) => q.id).join(", ")})</Label>
              <Textarea id="reply" rows={5} maxLength={8000} value={reply} onChange={(e) => setReply(e.target.value)}
                placeholder={"Write all your answers here, for example:\nQ-01: use Cormorant Infant\nQ-02: Sign In goes to our client portal\n\nAnything you leave out uses the default action."} />
              <p className="text-xs text-muted-foreground">Saved when you approve.</p>
            </div>
          )}
          {project.status === "awaiting_approval" && (
            <div className="space-y-2 rounded-md border p-3">
              <p className="text-sm font-medium">3 · Your approval</p>
              <p className="text-sm text-muted-foreground">Write your answers above (anything left out uses the default), then approve to continue to the build steps (not built yet).</p>
              <div className="flex gap-2">
                <Button onClick={() => decide(true)}>Approve</Button>
                <Button variant="outline" onClick={() => decide(false)}>Send back</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <WordPressSite projectId={project.id} site={wpSite} status={project.status} hasExtract={!!extract} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Activity</CardTitle>
        </CardHeader>
        <CardContent>
          {events.length ? (
            <ul className="space-y-2">
              {events.map((e) => (
                <li key={e.id} className="flex justify-between gap-3 text-sm">
                  <span>{e.message}</span><span className="shrink-0 text-xs text-muted-foreground">{timeAgo(e.created_at)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">No activity yet.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
