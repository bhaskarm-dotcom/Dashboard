import { z } from "zod";

export const AGENTS = [
  "design_data", "xd_design_data", "design_review", "global_setup", "page_build",
  "animation", "qa_review", "issue_triage", "resolution",
] as const;
export const SCOPES = ["default", ...AGENTS] as const;
export type Scope = (typeof SCOPES)[number];

export const AGENT_LABEL: Record<Scope, string> = {
  default: "Default (all agents)", design_data: "0 · Design Data", xd_design_data: "0X · XD Design Data",
  design_review: "1 · Design Review", global_setup: "2 · Global Setup", page_build: "3 · Page Build",
  animation: "4 · Animation", qa_review: "5 · QA Review", issue_triage: "6 · Issue Triage", resolution: "7 · Resolution",
};

export const apiKeySchema = z.object({
  api_key: z.string().trim().regex(/^sk-or-[A-Za-z0-9_-]{16,200}$/, "That does not look like an OpenRouter key (sk-or-…)"),
});

const modelId = z.string().trim().min(1).max(200).regex(/^[A-Za-z0-9._:\-/~]+$/, "Invalid model id");

export const modelConfigSchema = z.object({
  model: modelId,
  fallback_model: modelId.nullable().default(null),
  temperature: z.number().min(0).max(2).default(0.2),
  max_tokens: z.number().int().min(1).max(200_000).default(8192),
  timeout_ms: z.number().int().min(5_000).max(600_000).default(120_000),
  max_retries: z.number().int().min(0).max(5).default(2),
});
export type ModelConfig = z.infer<typeof modelConfigSchema>;
