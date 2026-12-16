import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const LABEL: Record<string, string> = {
  draft: "Draft", in_progress: "In progress", awaiting_approval: "Awaiting approval",
  completed: "Completed", failed: "Failed", archived: "Archived",
};
const TONE: Record<string, string> = {
  draft: "bg-muted text-muted-foreground",
  in_progress: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  awaiting_approval: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  completed: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  failed: "bg-red-500/15 text-red-700 dark:text-red-300",
  archived: "bg-muted text-muted-foreground",
};

export function StatusBadge({ status }: { status: string }) {
  return <Badge variant="outline" className={cn("border-transparent", TONE[status])}>{LABEL[status] ?? status}</Badge>;
}
