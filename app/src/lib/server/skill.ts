import { readFileSync } from "node:fs";
import path from "node:path";
import { parseSkill, type ParsedSkill } from "@/lib/server/skill-import";

// The skill ships with the app and is never user-supplied. SKILL_PATH overrides the repo location.
// shortcut: path assumes the repo layout (app/ next to skills/); in Phase 7 copy it into the deploy bundle.
const DEFAULT = path.resolve(process.cwd(), "../skills/original/design-to-wordpress-v1.skill");

let cached: ParsedSkill | null = null;
export function bundledSkill(): ParsedSkill {
  return (cached ??= parseSkill(new Uint8Array(readFileSync(process.env.SKILL_PATH || DEFAULT))));
}

export type AgentInfo = { file: string; title: string; bytes: number; content: string };
export function skillAgents(): AgentInfo[] {
  return bundledSkill().files.filter((f) => f.kind === "agent").map((f) => ({
    file: f.path.replace(/^agents\//, ""),
    title: /^#\s+(.+)$/m.exec(f.content)?.[1].trim() ?? f.path,
    bytes: f.size, content: f.content,
  }));
}
