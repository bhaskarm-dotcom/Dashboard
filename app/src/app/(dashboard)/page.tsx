import Link from "next/link";
import { Activity, AlertCircle, CheckCircle2, Cpu, DollarSign, FileText, FolderKanban, Loader, Percent } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/layout/page-header";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { timeAgo } from "@/lib/client-api";

export const metadata = { title: "Dashboard · Design to Elementor" };

function Stat({ icon: Icon, label, value, hint }: { icon: React.ElementType; label: string; value: string | number; hint?: string }) {
  return (
    <Card>
      <CardContent className="flex items-center gap-4 pt-6">
        <div className="rounded-md bg-muted p-2.5"><Icon className="size-5" /></div>
        <div className="min-w-0">
          <p className="text-2xl font-semibold leading-none">{value}</p>
          <p className="mt-1 text-sm text-muted-foreground">{label}</p>
          {hint && <p className="text-xs text-muted-foreground/70">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

export default async function DashboardPage() {
  const supabase = await createClient();
  const [stats, recent, events] = await Promise.all([
    supabase.from("project_stats").select("*").single(),
    supabase.from("projects").select("id,name,status,updated_at").neq("status", "archived").order("updated_at", { ascending: false }).limit(5),
    supabase.from("project_events").select("id,project_id,message,created_at").order("created_at", { ascending: false }).limit(8),
  ]);
  const s = stats.data;
  const finished = Number(s?.completed ?? 0) + Number(s?.failed ?? 0);
  const rate = finished ? `${Math.round((Number(s?.completed) / finished) * 100)}%` : "—";

  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Live figures from your projects."
        actions={<Button nativeButton={false} render={<Link href="/new" />}>New conversion</Button>}
      />
      {stats.error && (
        <p role="alert" className="mb-4 text-sm text-destructive">Could not load statistics. Try refreshing the page.</p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Stat icon={FolderKanban} label="Total projects" value={s?.total_projects ?? 0} />
        <Stat icon={Loader} label="In progress" value={s?.in_progress ?? 0} />
        <Stat icon={CheckCircle2} label="Completed conversions" value={s?.completed ?? 0} />
        <Stat icon={AlertCircle} label="Failed conversions" value={s?.failed ?? 0} />
        <Stat icon={FileText} label="Pages generated" value={s?.pages_generated ?? 0} />
        <Stat icon={Percent} label="Conversion success rate" value={rate} hint={finished ? `${finished} finished` : "No finished conversions yet"} />
        <Stat icon={Cpu} label="AI usage (tokens)" value="—" hint="Tracked once OpenRouter is connected (Phase 2)" />
        <Stat icon={DollarSign} label="Estimated AI cost" value="—" hint="Tracked once OpenRouter is connected (Phase 2)" />
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent projects</CardTitle>
            <CardDescription>Last updated</CardDescription>
          </CardHeader>
          <CardContent>
            {recent.data?.length ? (
              <ul className="divide-y">
                {recent.data.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                    <Link href={`/projects/${p.id}`} className="truncate text-sm font-medium hover:underline">{p.name}</Link>
                    <div className="flex shrink-0 items-center gap-3">
                      <StatusBadge status={p.status} />
                      <span className="text-xs text-muted-foreground">{timeAgo(p.updated_at)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">No projects yet. Start with a new conversion.</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base"><Activity className="size-4" /> Recent activity</CardTitle>
            <CardDescription>Agent activity appears here from Phase 3</CardDescription>
          </CardHeader>
          <CardContent>
            {events.data?.length ? (
              <ul className="space-y-2.5">
                {events.data.map((e) => (
                  <li key={e.id} className="flex items-start justify-between gap-3 text-sm">
                    <Link href={`/projects/${e.project_id}`} className="hover:underline">{e.message}</Link>
                    <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(e.created_at)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">No activity yet.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
