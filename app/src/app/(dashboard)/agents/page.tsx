import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatBytes } from "@/lib/client-api";
import { skillAgents, bundledSkill } from "@/lib/server/skill";

export const metadata = { title: "AI Agents · Design to Elementor" };
// File names look like 03-page-build-agent.md; model settings are keyed by 03 -> page_build.
const SCOPE: Record<string, string> = { "00": "design_data", "00x": "xd_design_data", "01": "design_review", "02": "global_setup", "03": "page_build", "04": "animation", "05": "qa_review", "06": "issue_triage", "07": "resolution" };

export default async function Page() {
  const supabase = await createClient();
  const { data: cfgs } = await supabase.from("model_configurations").select("scope,model");
  const model = (scope: string) => cfgs?.find((c) => c.scope === scope)?.model ?? cfgs?.find((c) => c.scope === "default")?.model;
  const skill = bundledSkill();
  const agents = skillAgents();
  return (
    <>
      <PageHeader title="AI Agents" description={`Built-in skill: ${skill.name} · ${agents.length} agents. Running agents arrives next in Phase 3.`} />
      <div className="grid max-w-4xl gap-3">
        {agents.map((a) => {
          const m = model(SCOPE[a.file.split("-")[0]] ?? "");
          return (
            <Card key={a.file}>
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2 text-base">{a.title} {m ? <Badge variant="secondary">{m}</Badge> : <Badge variant="outline">no model set</Badge>}</CardTitle>
                <CardDescription>{a.file} · {formatBytes(a.bytes)}</CardDescription>
              </CardHeader>
              <CardContent>
                <details><summary className="cursor-pointer text-sm text-muted-foreground">View instructions</summary>
                  <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap rounded-md border bg-muted/30 p-3 text-xs">{a.content}</pre></details>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </>
  );
}
