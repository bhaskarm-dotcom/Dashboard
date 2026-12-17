import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/layout/page-header";
import { ProjectsTable } from "@/components/projects-table";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Projects · Design to Elementor" };

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ archived?: string; q?: string }> }) {
  const sp = await searchParams;
  const archived = sp.archived === "1";
  const supabase = await createClient();
  let query = supabase.from("projects").select("*").order("updated_at", { ascending: false }).limit(200);
  query = archived ? query.eq("status", "archived") : query.neq("status", "archived");
  if (sp.q) query = query.ilike("name", `%${sp.q.slice(0, 120).replace(/[%_\\]/g, "\\$&")}%`);
  const { data, error } = await query;

  return (
    <>
      <PageHeader
        title="Projects"
        description={archived ? "Archived projects." : "All conversion projects."}
        actions={
          <div className="flex gap-2">
            <Button variant="outline" nativeButton={false} render={<Link href={archived ? "/projects" : "/projects?archived=1"} />}>
              {archived ? "Show active" : "Show archived"}
            </Button>
            <Button nativeButton={false} render={<Link href="/new" />}>New conversion</Button>
          </div>
        }
      />
      {error ? <p role="alert" className="text-sm text-destructive">Could not load projects.</p> : <ProjectsTable projects={data ?? []} archived={archived} />}
    </>
  );
}
