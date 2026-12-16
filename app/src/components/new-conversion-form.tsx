"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FileImage, FileText, Frame, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/client-api";
import { uploadProjectFile } from "@/lib/upload";
import { createProjectSchema } from "@/lib/validation/project";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

const TYPES = [
  { id: "figma_url", label: "Figma URL", hint: "Link to a Figma file or frame", icon: Frame, accept: "" },
  { id: "figma_file", label: "Figma .fig file", hint: "File > Save local copy", icon: Upload, accept: ".fig" },
  { id: "pdf", label: "PDF", hint: "Multi-page design document", icon: FileText, accept: ".pdf,application/pdf" },
  { id: "image", label: "Screenshots", hint: "PNG, JPG, JPEG or WebP", icon: FileImage, accept: ".png,.jpg,.jpeg,.webp" },
] as const;

export function NewConversionForm() {
  const router = useRouter();
  const [type, setType] = useState<(typeof TYPES)[number]["id"]>("figma_url");
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const current = TYPES.find((t) => t.id === type)!;

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const f = new FormData(e.currentTarget);
    const parsed = createProjectSchema.safeParse({
      name: f.get("name"),
      description: f.get("description") || undefined,
      input_type: type,
      figma_url: type === "figma_url" ? f.get("figma_url") : undefined,
    });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (type !== "figma_url" && files.length === 0) return setError("Choose at least one file");
    if (type !== "image" && files.length > 1) return setError("Choose a single file for this input type");

    setBusy(true);
    let project: { id: string };
    try {
      project = await api<{ id: string }>("/api/projects", { json: parsed.data });
    } catch (err) {
      setBusy(false);
      return setError(err instanceof Error ? err.message : "Could not create project");
    }
    const failures: string[] = [];
    for (const file of files) {
      try {
        await uploadProjectFile(project.id, file);
      } catch (err) {
        failures.push(err instanceof Error ? err.message : `${file.name}: failed`);
      }
    }
    setBusy(false);
    if (failures.length) toast.error(failures.join("\n"));
    else toast.success("Project created");
    router.push(`/projects/${project.id}`);
  }

  return (
    <form onSubmit={onSubmit} className="max-w-2xl space-y-6" noValidate>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Design source</legend>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {TYPES.map((t) => (
            <label
              key={t.id}
              className={cn(
                "flex cursor-pointer flex-col gap-1 rounded-lg border p-3 text-sm transition-colors hover:bg-muted/50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                type === t.id && "border-primary bg-muted",
              )}
            >
              <input type="radio" name="input_type" value={t.id} checked={type === t.id} className="sr-only"
                onChange={() => { setType(t.id); setFiles([]); setError(null); }} />
              <t.icon className="size-4" />
              <span className="font-medium">{t.label}</span>
              <span className="text-xs text-muted-foreground">{t.hint}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <Label htmlFor="name">Project name</Label>
        <Input id="name" name="name" maxLength={120} required placeholder="e.g. Acme marketing site" />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="description">Description <span className="text-muted-foreground">(optional)</span></Label>
        <Textarea id="description" name="description" maxLength={2000} rows={3} />
      </div>

      {type === "figma_url" ? (
        <div className="space-y-1.5">
          <Label htmlFor="figma_url">Figma URL</Label>
          <Input id="figma_url" name="figma_url" type="url" placeholder="https://www.figma.com/design/…" required />
          <p className="text-xs text-muted-foreground">Fetching from Figma needs an access token, which you add in Settings in Phase 4.</p>
        </div>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor="files">{current.label}{type === "image" && "s"}</Label>
          <Input id="files" type="file" accept={current.accept} multiple={type === "image"}
            onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
          <p className="text-xs text-muted-foreground">Max 50 MB per file. File contents are verified, not just the extension.</p>
        </div>
      )}

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={busy}>
        {busy && <Loader2 className="size-4 animate-spin" />} Create project
      </Button>
    </form>
  );
}
