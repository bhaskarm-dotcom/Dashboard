import { describe, expect, it } from "vitest";
import { parseQuestions } from "@/lib/review-questions";

const md = `### 4. Design Issues & Questions

| ID | Category | Issue / Question | Default Action |
| :--- | :--- | :--- | :--- |
| **Q-01** | Typography | Which is the final brand serif? | Use **Cormorant Infant** for Serifs. |
| **Q-02** | Functionality | "Sign In" links: external portals? | Set as external link placeholders. |
| Q-03 | Mobile | No mobile artboards. | Stack 1-column. |
Some other | row | with | cells
`;
describe("parseQuestions", () => {
  it("reads the Q-NN rows and ignores the header and other rows", () => {
    const q = parseQuestions(md);
    expect(q.map((x) => x.id)).toEqual(["Q-01", "Q-02", "Q-03"]);
    expect(q[0]).toEqual({ id: "Q-01", category: "Typography", question: "Which is the final brand serif?", defaultAction: "Use Cormorant Infant for Serifs." });
  });
  it("returns nothing for empty output", () => expect(parseQuestions(null)).toEqual([]));
});
