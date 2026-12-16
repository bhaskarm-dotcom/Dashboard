import { z } from "zod";

export const INPUT_TYPES = ["figma_url", "figma_file", "pdf", "image"] as const;
export const STATUSES = ["draft", "in_progress", "awaiting_approval", "completed", "failed", "archived"] as const;

// Only https figma.com URLs (mirrors the DB check; also a first SSRF guard).
export const figmaUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === "https:" && (u.hostname === "figma.com" || u.hostname.endsWith(".figma.com"));
    } catch {
      return false;
    }
  }, "Must be an https://figma.com URL");

export const createProjectSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(120),
    description: z.string().trim().max(2000).optional(),
    input_type: z.enum(INPUT_TYPES),
    figma_url: figmaUrl.optional(),
  })
  .refine((v) => v.input_type !== "figma_url" || !!v.figma_url, {
    path: ["figma_url"],
    message: "Figma URL is required",
  });

export const updateProjectSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(2000).nullable(),
    figma_url: figmaUrl.nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

export const archiveSchema = z.object({ archived: z.boolean() });

export const listQuerySchema = z.object({
  status: z.enum(STATUSES).optional(),
  q: z.string().trim().max(120).optional(),
  archived: z.enum(["true", "false"]).optional(),
});

export type CreateProject = z.infer<typeof createProjectSchema>;
