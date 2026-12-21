export type ReviewQuestion = { id: string; category: string; question: string; defaultAction: string };

/** Pulls the Q-NN rows out of the markdown table Agent 1 writes: | **Q-01** | Category | Question | Default action | */
export function parseQuestions(markdown: string | null): ReviewQuestion[] {
  const seen = new Set<string>(), out: ReviewQuestion[] = [];
  for (const line of (markdown ?? "").split("\n")) {
    const cells = line.split("|").map((c) => c.trim());
    const id = /^\*{0,2}(Q-\d{1,3})\*{0,2}$/.exec(cells[1] ?? "")?.[1];
    if (!id || seen.has(id) || cells.length < 5) continue;
    seen.add(id);
    const strip = (s: string) => s.replace(/\*\*/g, "").trim();
    out.push({ id, category: strip(cells[2]), question: strip(cells[3]), defaultAction: strip(cells[4]) });
  }
  return out;
}
