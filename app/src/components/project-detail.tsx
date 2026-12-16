"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Download, Loader2, Trash2, Upload } from "lucide-react";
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
type Event_ = { id: number; message: string; created_at: string };

export function ProjectDetail({ project, files, events }: { project: Project; files: File_[]; events: Event_[] }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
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
        await uploadProjectFile(project.id, file);
        toast.success(`Uploaded ${file.name}`);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Upload failed");
      }
    }
    if (fileInput.current) fileInput.current.value = "";
    setUploading(false);
    router.refresh();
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
                </div>
              )}
              <Button type="submit" disabled={saving}>{saving && <Loader2 className="size-4 animate-spin" />} Save changes</Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Design files</CardTitle>
            <CardDescription>PNG, JPG, JPEG, WebP, PDF or .fig, up to 50 MB each.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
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
              <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">No files uploaded.</p>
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
          <CardTitle className="text-base">Activity</CardTitle>
          <CardDescription>Agent runs and logs appear here once the pipeline is enabled (Phase 3).</CardDescription>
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
