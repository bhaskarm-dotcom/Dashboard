import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { summarise } from "@/lib/server/design-extract";
import { ProjectDetail } from "@/components/project-detail";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const [project, files, events, runs, extract, note, wp] = await Promise.all([
    supabase.from("projects").select("*").eq("id", id).maybeSingle(),
    supabase.from("project_files").select("*").eq("project_id", id).order("created_at", { ascending: false }),
    supabase.from("project_events").select("*").eq("project_id", id).order("created_at", { ascending: false }).limit(50),
    supabase.from("agent_runs").select("id,status,output,error_code,created_at").eq("project_id", id).order("created_at", { ascending: false }).limit(1),
    // shortcut: loads the whole extract to summarise it; store the summary beside the data if extracts grow large.
    supabase.from("design_extracts").select("data").eq("project_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("review_notes").select("note").eq("project_id", id).order("updated_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("wordpress_connections").select("id,label,site_url,username,is_production,last_status,last_checked_at").eq("project_id", id).maybeSingle(),
  ]);
  if (!project.data) notFound();
  return (
    <>
      <Link href="/projects" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Projects
      </Link>
      <ProjectDetail project={project.data} files={files.data ?? []} events={events.data ?? []} lastRun={runs.data?.[0] ?? null} extract={extract.data ? summarise(extract.data.data) : null} note={note.data?.note ?? ""} wpSite={wp.data ?? null} />
    </>
  );
}
