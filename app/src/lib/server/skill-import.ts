import { createHash } from "node:crypto";
import { unzipSync } from "fflate";

export const LIMITS = { zipBytes: 5 * 1024 * 1024, entries: 300, fileBytes: 1024 * 1024, totalBytes: 10 * 1024 * 1024, ratio: 100 };
const TEXT_EXT = new Set(["md", "ps1", "php", "json", "txt", "js", "css", "html", "yml", "yaml"]);
export type SkillKind = "skill" | "agent" | "template" | "reference" | "tool" | "other";
export type SkillFile = { path: string; kind: SkillKind; content: string; size: number; sha256: string };
export type ParsedSkill = { name: string; sha256: string; files: SkillFile[] };

/** Thrown for any package we refuse; the message is safe to show to the admin. */
export class SkillImportError extends Error {}
const bad = (m: string): never => { throw new SkillImportError(m); };

const sha = (b: Uint8Array | string) => createHash("sha256").update(b).digest("hex");

/** Returns a clean relative path or throws. Rejects traversal, absolute, backslash, drive letters, control chars. */
export function safePath(raw: string): string {
  if (raw.length > 200 || /[\0-\x1f\\]/.test(raw) || raw.startsWith("/") || /^[a-zA-Z]:/.test(raw)) bad(`Unsafe path: ${raw.slice(0, 80)}`);
  const parts = raw.split("/");
  if (parts.some((p) => p === ".." || p === "." || p === "")) bad(`Unsafe path: ${raw.slice(0, 80)}`);
  return parts.join("/");
}

const kindOf = (p: string): SkillKind =>
  p === "SKILL.md" ? "skill" : p.startsWith("agents/") ? "agent" : p.startsWith("templates/") ? "template"
  : p.startsWith("reference/") ? "reference" : p.startsWith("tools/") ? "tool" : "other";

/**
 * Parses a .skill (zip) entirely in memory. Nothing is written to disk or executed, so symlink entries
 * (which fflate hands back as small regular files) and tool scripts are inert data.
 * shortcut: symlinks are not detected as such; if files are ever extracted to disk, add a mode check first.
 */
export function parseSkill(zip: Uint8Array): ParsedSkill {
  if (zip.byteLength > LIMITS.zipBytes) bad(`Package is larger than ${LIMITS.zipBytes / 1048576} MB`);
  let total = 0, count = 0;
  let raw: Record<string, Uint8Array>;
  try {
    raw = unzipSync(zip, {
      filter(f) {
        if (f.name.endsWith("/") || f.name.startsWith("__MACOSX/") || f.name.endsWith(".DS_Store")) return false;
        if (++count > LIMITS.entries) bad(`More than ${LIMITS.entries} files`);
        if (f.originalSize > LIMITS.fileBytes) bad(`File too large: ${f.name.slice(0, 80)}`);
        if (f.size > 0 && f.originalSize / f.size > LIMITS.ratio) bad(`Suspicious compression ratio: ${f.name.slice(0, 80)}`);
        total += f.originalSize;
        if (total > LIMITS.totalBytes) bad("Package expands to more than the size limit");
        return true;
      },
    });
  } catch (e) {
    if (e instanceof SkillImportError) throw e;
    return bad("Not a valid .skill (zip) file");
  }

  const names = Object.keys(raw).map(safePath);
  if (!names.length) bad("Package is empty");
  const roots = new Set(names.map((n) => n.split("/")[0]));
  if (roots.size !== 1 || names.some((n) => !n.includes("/"))) bad("Package must contain exactly one top-level folder");
  const root = [...roots][0];

  const files: SkillFile[] = [];
  for (const [full, bytes] of Object.entries(raw)) {
    const path = safePath(full).slice(root.length + 1);
    const ext = path.includes(".") ? path.split(".").pop()!.toLowerCase() : "";
    if (!TEXT_EXT.has(ext)) bad(`File type not allowed: ${path.slice(0, 80)}`);
    if (bytes.includes(0)) bad(`Binary content not allowed: ${path.slice(0, 80)}`);
    let content: string;
    try { content = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return bad(`Not valid UTF-8: ${path.slice(0, 80)}`); }
    files.push({ path, kind: kindOf(path), content, size: bytes.byteLength, sha256: sha(bytes) });
  }

  const skillMd = files.find((f) => f.kind === "skill");
  if (!skillMd) bad("SKILL.md is missing");
  if (!files.some((f) => f.kind === "agent")) bad("No agent files found in agents/");

  const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(skillMd!.content)?.[1];
  const declared = fm && /^name:\s*["']?([^\r\n"']+)["']?\s*$/m.exec(fm)?.[1].trim();
  const name = declared || root;
  if (!/^[a-z0-9][a-z0-9-]{0,59}$/.test(name)) bad("Skill name must be lowercase letters, digits and dashes");

  files.sort((a, b) => a.path.localeCompare(b.path));
  return { name, sha256: sha(zip), files };
}
