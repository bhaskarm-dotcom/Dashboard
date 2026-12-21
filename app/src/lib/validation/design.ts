import { z } from "zod";

// design-data/v1: every input (Figma API now; .fig, PDF, image later) converges here.
// Unknown values are null and get an `uncertainties` entry, never a guess.
const box = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() });
const textStyle = z.object({
  font: z.string().nullable(), size: z.number().nullable(), weight: z.number().nullable(),
  lineHeight: z.number().nullable(), letterSpacing: z.number().nullable(), align: z.string().nullable(), color: z.string().nullable(),
});

// Layer tree of a section (Phase 4b): boxes are absolute in the frame's space; text nodes point at `text[]` by id, image nodes at `assets[]`.
export type TreeNode = {
  id: string; kind: "frame" | "text" | "image" | "vector" | "rect"; name: string; box: { x: number; y: number; w: number; h: number };
  layout?: { mode: "HORIZONTAL" | "VERTICAL"; gap: number | null; padding: [number, number, number, number] | null; primary: string | null; counter: string | null };
  fills: string[]; radius?: number; stroke?: { color: string; weight: number }; bgImage?: string; children?: TreeNode[];
};
const treeNode: z.ZodType<TreeNode> = z.lazy(() => z.object({
  id: z.string(), kind: z.enum(["frame", "text", "image", "vector", "rect"]), name: z.string(), box,
  layout: z.object({ mode: z.enum(["HORIZONTAL", "VERTICAL"]), gap: z.number().nullable(), padding: z.tuple([z.number(), z.number(), z.number(), z.number()]).nullable(), primary: z.string().nullable(), counter: z.string().nullable() }).optional(),
  fills: z.array(z.string()), radius: z.number().optional(), stroke: z.object({ color: z.string(), weight: z.number() }).optional(), bgImage: z.string().optional(),
  children: z.array(treeNode).optional(),
}));

export const designDataSchema = z.object({
  schema: z.literal("design-data/v1"),
  meta: z.object({ fileKey: z.string(), fileName: z.string().nullable(), extractedAt: z.string(), truncated: z.boolean() }),
  source: z.object({ type: z.enum(["figma_api", "fig_file"]), url: z.string().nullable() }),
  // breakpoint/variantOf are optional so extracts saved before Phase 4b-2 still validate.
  pages: z.array(z.object({ id: z.string(), name: z.string(), box, sectionIds: z.array(z.string()), breakpoint: z.enum(["desktop", "tablet", "mobile"]).optional(), variantOf: z.string().nullable().optional() })),
  sections: z.array(z.object({
    id: z.string(), pageId: z.string(), name: z.string(), type: z.string(), box,
    layout: z.object({ mode: z.string().nullable(), gap: z.number().nullable(), padding: z.tuple([z.number(), z.number(), z.number(), z.number()]).nullable() }),
    fills: z.array(z.string()), nodeCount: z.number(), tree: treeNode.optional(),
  })),
  text: z.array(z.object({
    id: z.string(), sectionId: z.string(), name: z.string(), characters: z.string(), style: textStyle,
    runs: z.array(z.object({ start: z.number(), end: z.number(), color: z.string().nullable(), font: z.string().nullable(), size: z.number().nullable(), weight: z.number().nullable() })),
  })),
  typography: z.array(z.object({ font: z.string(), size: z.number(), weight: z.number(), count: z.number() })),
  colors: z.array(z.object({ hex: z.string(), count: z.number(), verified: z.boolean() })),
  spacing: z.array(z.object({ value: z.number(), count: z.number() })),
  assets: z.array(z.object({ id: z.string(), sectionId: z.string(), name: z.string(), kind: z.enum(["image", "vector"]), imageRef: z.string().nullable(), storagePath: z.string().optional(), box })),
  states: z.array(z.object({ id: z.string(), sectionId: z.string(), component: z.string(), state: z.string(), props: z.record(z.string(), z.string()) })).default([]),
  uncertainties: z.array(z.object({ code: z.string(), message: z.string(), nodeId: z.string().nullable() })),
});
export type DesignData = z.infer<typeof designDataSchema>;
